const fs=require("node:fs");
const path=require("node:path");
const readline=require("node:readline");
const {Readable}=require("node:stream");
const {extractFeatures,FEATURE_NAMES,tokenize}=require("../src/ai-features");

const HC3_DATASETS=[
 {name:"wiki_csai",url:"https://huggingface.co/datasets/Hello-SimpleAI/HC3/resolve/main/wiki_csai.jsonl",sourceLicense:"Wikipedia-derived; CC BY-SA applies"},
 {name:"reddit_eli5",url:"https://huggingface.co/datasets/Hello-SimpleAI/HC3/resolve/main/reddit_eli5.jsonl",sourceLicense:"ELI5-derived; source-specific terms apply"}
];
const SMIGIEL_DATASET="strebeyko/smigiel";
const MIN_WORDS=35,MIN_CHARS=180,MAX_HC3_PAIRS=30000;
const SMIGIEL_LIMITS={train:2500,validation:500,test:700};

function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function chooseAnswer(values){if(!Array.isArray(values))return null;return values.find(v=>typeof v==="string"&&v.trim().length>=MIN_CHARS&&tokenize(v).length>=MIN_WORDS)?.trim()||null;}
async function readHc3Dataset(dataset,examples,seen){
 console.log("Downloading HC3 "+dataset.name+"...");
 const response=await fetch(dataset.url,{headers:{"User-Agent":"John-Bot-AI-Detector/3.0"}});
 if(!response.ok||!response.body)throw new Error("HC3 download failed for "+dataset.name+": HTTP "+response.status);
 const lines=readline.createInterface({input:Readable.fromWeb(response.body),crlfDelay:Infinity});
 let rows=0;
 for await(const line of lines){
  if(!line.trim())continue;rows++;let row;try{row=JSON.parse(line);}catch{continue;}
  const human=chooseAnswer(row.human_answers),ai=chooseAnswer(row.chatgpt_answers);
  if(!human||!ai)continue;
  const question=String(row.question||row.id||rows),hk=hash(human),ak=hash(ai);
  if(hk===ak||seen.has(hk)||seen.has(ak))continue;seen.add(hk);seen.add(ak);
  const bucket=hash(question)%10,split=bucket===0?"test":bucket===1?"validation":"train";
  examples[split].push({text:human,label:0,source:"HC3/"+dataset.name},{text:ai,label:1,source:"HC3/"+dataset.name});
  if(examples.train.filter(x=>x.source.startsWith("HC3/")&&x.label===0).length>=MAX_HC3_PAIRS)break;
 }
 console.log("Read "+rows+" rows from HC3 "+dataset.name+".");
}
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function getSmigielConfig(){
 const response=await fetch("https://datasets-server.huggingface.co/splits?dataset="+encodeURIComponent(SMIGIEL_DATASET));
 if(!response.ok)throw new Error("Could not inspect ŚMIGIEL splits: HTTP "+response.status);
 const data=await response.json();
 const config=(data.splits||[]).find(x=>x.split==="train")?.config;
 if(!config)throw new Error("No train split found in ŚMIGIEL dataset-server response.");
 const names=new Set((data.splits||[]).filter(x=>x.config===config).map(x=>x.split));
 for(const required of ["train","test_b"])if(!names.has(required))throw new Error("ŚMIGIEL is missing official "+required+" split. Available: "+[...names].join(", "));
 return config;
}
async function readSmigielSplit(rawSplit,config,examples,seen){
 const targets=rawSplit==="train"?["train","validation"]:["test"];
 const counts=Object.fromEntries(targets.map(name=>[name,{human:0,ai:0}]));
 let offset=0,requests=0;
 const complete=()=>targets.every(name=>counts[name].human>=SMIGIEL_LIMITS[name]&&counts[name].ai>=SMIGIEL_LIMITS[name]);
 console.log("Reading ŚMIGIEL Polish "+rawSplit+" split with rate-limited pagination...");
 while(!complete()&&offset<100000){
  if(requests>0)await delay(2100);
  const url="https://datasets-server.huggingface.co/rows?dataset="+encodeURIComponent(SMIGIEL_DATASET)+"&config="+encodeURIComponent(config)+"&split="+encodeURIComponent(rawSplit)+"&offset="+offset+"&length=100";
  let response;
  for(let attempt=0;attempt<5;attempt++){
   response=await fetch(url);
   if(response.status!==429)break;
   const retryAfter=Number(response.headers.get("retry-after"));
   const wait=retryAfter>0?retryAfter*1000:60000;
   console.warn("ŚMIGIEL API rate limit at offset "+offset+"; retrying in "+wait+"ms.");
   await delay(wait);
  }
  if(!response||!response.ok)throw new Error("ŚMIGIEL "+rawSplit+" rows request failed at offset "+offset+": HTTP "+(response&&response.status));
  const data=await response.json(),rows=data.rows||[];
  if(!rows.length)break;
  requests++;
  for(const entry of rows){
   const row=entry.row||{},text=typeof row.text==="string"?row.text.trim():"";
   const label=Number.isInteger(row.key)?row.key:(row.model==="human"?0:1);
   if((label!==0&&label!==1)||text.length<MIN_CHARS||tokenize(text).length<MIN_WORDS)continue;
   const id=hash(text);
   if(seen.has(id))continue;
   const target=rawSplit==="train"?(id%10===0?"validation":"train"):"test";
   if(label===0&&counts[target].human>=SMIGIEL_LIMITS[target])continue;
   if(label===1&&counts[target].ai>=SMIGIEL_LIMITS[target])continue;
   seen.add(id);counts[target][label===0?"human":"ai"]++;
   examples[target].push({text,label,source:"SMIGIEL/Polish"});
  }
  offset+=rows.length;
  if(rows.length<100)break;
 }
 console.log("ŚMIGIEL "+rawSplit+": "+JSON.stringify(counts)+" from "+requests+" pages.");
 for(const target of targets)if(counts[target].human<Math.min(SMIGIEL_LIMITS[target],200)||counts[target].ai<Math.min(SMIGIEL_LIMITS[target],200))throw new Error("Not enough balanced ŚMIGIEL examples in "+target+": "+JSON.stringify(counts[target]));
 return counts;
}
function standardize(train){
 const n=train.length,d=FEATURE_NAMES.length,means=Array(d).fill(0),scales=Array(d).fill(0);
 for(const x of train)x.features.forEach((v,i)=>means[i]+=v);
 for(let i=0;i<d;i++)means[i]/=n;
 for(const x of train)x.features.forEach((v,i)=>scales[i]+=(v-means[i])**2);
 for(let i=0;i<d;i++)scales[i]=Math.sqrt(scales[i]/n)||1;
 return{means,scales};
}
function sigmoid(x){if(x>=0)return 1/(1+Math.exp(-x));const e=Math.exp(x);return e/(1+e);}
function fit(train,means,scales){
 const weights=Array(FEATURE_NAMES.length).fill(0);let intercept=0;
 const learningRate=.12,regularization=.015,epochs=180;
 for(let epoch=0;epoch<epochs;epoch++){
  const gradients=Array(weights.length).fill(0);let interceptGradient=0;
  for(const item of train){
   let logit=intercept;
   for(let j=0;j<weights.length;j++)logit+=weights[j]*((item.features[j]-means[j])/scales[j]);
   const error=sigmoid(logit)-item.label;interceptGradient+=error;
   for(let j=0;j<weights.length;j++)gradients[j]+=error*((item.features[j]-means[j])/scales[j]);
  }
  const rate=learningRate/train.length;intercept-=rate*interceptGradient;
  for(let j=0;j<weights.length;j++)weights[j]-=rate*(gradients[j]+regularization*weights[j]);
 }
 return{weights,intercept};
}
function predict(item,model){let x=model.intercept;for(let i=0;i<model.weights.length;i++)x+=model.weights[i]*((item.features[i]-model.means[i])/model.scales[i]);return sigmoid(x);}
function metrics(items,model,threshold){
 let tp=0,tn=0,fp=0,fn=0;
 for(const item of items){const positive=predict(item,model)>=threshold;if(positive&&item.label===1)tp++;else if(positive&&item.label===0)fp++;else if(!positive&&item.label===0)tn++;else fn++;}
 const precision=tp/Math.max(tp+fp,1),recall=tp/Math.max(tp+fn,1),specificity=tn/Math.max(tn+fp,1);
 return{samples:items.length,accuracy:(tp+tn)/Math.max(items.length,1),precision,recall,f1:2*precision*recall/Math.max(precision+recall,1e-12),falsePositiveRate:fp/Math.max(fp+tn,1),balancedAccuracy:(recall+specificity)/2,confusion:{truePositive:tp,trueNegative:tn,falsePositive:fp,falseNegative:fn}};
}
function bySource(items,model,threshold){
 const sources=[...new Set(items.map(x=>x.source))].sort(),result={};
 for(const source of sources)result[source]=metrics(items.filter(x=>x.source===source),model,threshold);
 return result;
}
async function main(){
 const examples={train:[],validation:[],test:[]},seen=new Set();
 for(const dataset of HC3_DATASETS)await readHc3Dataset(dataset,examples,seen);
 const smigielConfig=await getSmigielConfig();
 await readSmigielSplit("train",smigielConfig,examples,seen);
 await readSmigielSplit("test_b",smigielConfig,examples,seen);
 for(const split of Object.keys(examples))examples[split]=examples[split].map(x=>({...x,features:extractFeatures(x.text)}));
 const counts=split=>({human:examples[split].filter(x=>x.label===0).length,ai:examples[split].filter(x=>x.label===1).length,bySource:Object.fromEntries([...new Set(examples[split].map(x=>x.source))].sort().map(source=>[source,{human:examples[split].filter(x=>x.source===source&&x.label===0).length,ai:examples[split].filter(x=>x.source===source&&x.label===1).length}]))});
 if(examples.train.length<1000||examples.validation.length<100||examples.test.length<100)throw new Error("Not enough balanced data: "+JSON.stringify({train:counts("train"),validation:counts("validation"),test:counts("test")}));
 const {means,scales}=standardize(examples.train),fitted=fit(examples.train,means,scales),model={...fitted,means,scales};
 let threshold=.5,best=-1,thresholdConstraintMet=false;
 for(let t=.20;t<=.9001;t+=.01){
  const sourceMetrics=bySource(examples.validation,model,t),values=Object.values(sourceMetrics);
  if(values.length<2||values.some(m=>m.falsePositiveRate>.10))continue;
  const score=Math.min(...values.map(m=>m.balancedAccuracy));
  if(score>best){best=score;threshold=Number(t.toFixed(2));thresholdConstraintMet=true;}
 }
 const validation=metrics(examples.validation,model,threshold),heldOutTest=metrics(examples.test,model,threshold);
 const output={
  version:3,trainedAt:new Date().toISOString(),featureNames:FEATURE_NAMES,means,scales,weights:fitted.weights,intercept:fitted.intercept,threshold,
  dataset:{name:"HC3 + ŚMIGIEL Polish Human/Machine Text Corpus",sources:HC3_DATASETS.map(x=>({name:"HC3/"+x.name,license:x.sourceLicense,url:"https://huggingface.co/datasets/Hello-SimpleAI/HC3"})).concat([{name:"ŚMIGIEL",license:"CC BY 4.0",url:"https://huggingface.co/datasets/strebeyko/smigiel",paper:"Strebeyko, Wróblewska & Przybyła (2026), Śmigiel Dataset: Laying Foundations for Investigating Machine-Generated Text Detection in Polish, LREC 2026, DOI 10.63317/3p7ghe9pfm8v"}]),licenseNotes:"HC3 is CC-BY-SA-4.0 with source-specific restrictions; ŚMIGIEL is CC-BY-4.0. Preserve dataset attribution."},
  counts:{train:counts("train"),validation:counts("validation"),test:counts("test")},
  metrics:{threshold,validation,validationBySource:bySource(examples.validation,model,threshold),heldOutTest,heldOutTestBySource:bySource(examples.test,model,threshold),validationFprConstraint:0.10,validationFprConstraintMet:thresholdConstraintMet},
  limitations:["HC3 contains older English question-answering material; ŚMIGIEL adds Polish text from multiple domains and eight LLM families.","The model remains a small stylometric logistic-regression classifier and may not generalize to casual short Discord messages, unseen genres, newer generators or heavily edited hybrid text.","Per-source held-out results are more informative than a pooled score; neither is guaranteed real-world Discord accuracy.","Scores are not calibrated probabilities and must never be treated as proof of authorship."]
 };
 const root=path.join(__dirname,"..");
 fs.writeFileSync(path.join(root,"data","ai-model.json"),JSON.stringify(output,null,2)+"\n");
 fs.writeFileSync(path.join(root,"data","ai-training-report.json"),JSON.stringify({trainedAt:output.trainedAt,dataset:output.dataset,counts:output.counts,metrics:output.metrics,limitations:output.limitations},null,2)+"\n");
 console.log(JSON.stringify({counts:output.counts,metrics:output.metrics},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});

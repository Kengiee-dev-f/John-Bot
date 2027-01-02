const fs=require("node:fs");
const path=require("node:path");
const readline=require("node:readline");
const {Readable}=require("node:stream");
const {extractFeatures,FEATURE_NAMES,tokenize,detectLanguage}=require("../src/ai-features");
const DATASETS=[
 {name:"wiki_csai",url:"https://huggingface.co/datasets/Hello-SimpleAI/HC3/resolve/main/wiki_csai.jsonl",sourceLicense:"Wikipedia-derived; CC BY-SA applies"},
 {name:"reddit_eli5",url:"https://huggingface.co/datasets/Hello-SimpleAI/HC3/resolve/main/reddit_eli5.jsonl",sourceLicense:"ELI5-derived; BSD source terms apply"}
];
const MIN_WORDS=35,MIN_CHARS=180,MAX_PAIRS=30000;
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function chooseAnswer(values){if(!Array.isArray(values))return null;return values.find(v=>typeof v==="string"&&v.trim().length>=MIN_CHARS&&tokenize(v).length>=MIN_WORDS)?.trim()||null;}
async function readDataset(dataset,examples,seen){
 console.log("Downloading "+dataset.name+"...");
 const response=await fetch(dataset.url,{headers:{"User-Agent":"John-Bot-AI-Detector/2.0"}});
 if(!response.ok||!response.body)throw new Error("Download failed for "+dataset.name+": HTTP "+response.status);
 const lines=readline.createInterface({input:Readable.fromWeb(response.body),crlfDelay:Infinity});
 let rows=0,skippedLanguage=0;
 for await(const line of lines){
  if(!line.trim())continue;rows++;let row;try{row=JSON.parse(line);}catch{continue;}
  const human=chooseAnswer(row.human_answers),ai=chooseAnswer(row.chatgpt_answers);
  if(!human||!ai)continue;
  // Training is strictly English-only. Never add Polish or uncertain-language samples.
  if(detectLanguage(human).language!=="English"||detectLanguage(ai).language!=="English"){skippedLanguage++;continue;}
  const question=String(row.question||row.id||rows),hk=hash(human),ak=hash(ai);
  if(hk===ak||seen.has(hk)||seen.has(ak))continue;seen.add(hk);seen.add(ak);
  const bucket=hash(question)%10,split=bucket===0?"test":bucket===1?"validation":"train";
  examples[split].push({text:human,label:0,source:dataset.name},{text:ai,label:1,source:dataset.name});
  if(examples.train.length/2>=MAX_PAIRS&&examples.validation.length/2>=2500&&examples.test.length/2>=2500)break;
 }
 console.log("Read "+rows+" rows from "+dataset.name+"; skipped "+skippedLanguage+" rows that were not confidently English.");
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
async function main(){
 const examples={train:[],validation:[],test:[]},seen=new Set();
 for(const dataset of DATASETS)await readDataset(dataset,examples,seen);
 for(const split of Object.keys(examples))examples[split]=examples[split].map(x=>({...x,features:extractFeatures(x.text)}));
 const counts=split=>({human:examples[split].filter(x=>x.label===0).length,ai:examples[split].filter(x=>x.label===1).length});
 if(examples.train.length<1000||examples.validation.length<100||examples.test.length<100)throw new Error("Not enough balanced English-only data: "+JSON.stringify({train:counts("train"),validation:counts("validation"),test:counts("test")}));
 const {means,scales}=standardize(examples.train),fitted=fit(examples.train,means,scales),model={...fitted,means,scales};
 let threshold=.5,best=-1;
 for(let t=.25;t<=.8001;t+=.01){const m=metrics(examples.validation,model,t);if(m.falsePositiveRate<=.20&&m.balancedAccuracy>best){best=m.balancedAccuracy;threshold=Number(t.toFixed(2));}}
 const validation=metrics(examples.validation,model,threshold),heldOutTest=metrics(examples.test,model,threshold);
 const output={
  version:2,trainedAt:new Date().toISOString(),featureNames:FEATURE_NAMES,means,scales,weights:fitted.weights,intercept:fitted.intercept,threshold,
  dataset:{name:"Human ChatGPT Comparison Corpus (HC3)",revision:"4d0ff18143b5a7e1b1e79beb540c04549d1e59d3",url:"https://huggingface.co/datasets/Hello-SimpleAI/HC3",license:"CC-BY-SA-4.0; source-specific restrictions apply",selectedSources:DATASETS.map(x=>({name:x.name,sourceLicense:x.sourceLicense})),attribution:"Guo et al. (2023), How Close is ChatGPT to Human Experts? Comparison Corpus, Evaluation, and Detection."},
  counts:{train:counts("train"),validation:counts("validation"),test:counts("test")},
  metrics:{threshold,validation,heldOutTest},
  languagePolicy:"English-only: every human and AI sample must pass the conservative English language gate; Polish and uncertain-language samples are excluded.",
  limitations:["HC3 mainly compares human answers with older ChatGPT answers.","The classifier may learn dataset/domain artifacts and may not generalize to casual Discord messages or newer models.","Scores are not calibrated probabilities and must never be treated as proof of authorship."]
 };
 const root=path.join(__dirname,"..");
 fs.writeFileSync(path.join(root,"data","ai-model.json"),JSON.stringify(output,null,2)+"\n");
 fs.writeFileSync(path.join(root,"data","ai-training-report.json"),JSON.stringify({trainedAt:output.trainedAt,counts:output.counts,metrics:output.metrics,dataset:output.dataset,languagePolicy:output.languagePolicy,limitations:output.limitations},null,2)+"\n");
 console.log(JSON.stringify({counts:output.counts,metrics:output.metrics,languagePolicy:output.languagePolicy},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1;});

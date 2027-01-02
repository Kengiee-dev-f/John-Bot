const fs=require("node:fs");
const path=require("node:path");
const {extractFeatures,FEATURE_NAMES}=require("./ai-features");
const corpusPath=path.join(__dirname,"..","data","ai-reference-corpus.json");
const modelPath=path.join(__dirname,"..","data","ai-model.json");
const referenceTexts=JSON.parse(fs.readFileSync(corpusPath,"utf8")).map(x=>x.text);
const referenceVectors=referenceTexts.map(extractFeatures);
const referenceProfile=referenceVectors[0].map((_,i)=>referenceVectors.reduce((s,v)=>s+v[i],0)/referenceVectors.length);
let model=null;
function validModel(candidate){
 return Boolean(candidate&&Array.isArray(candidate.weights)&&candidate.weights.length===FEATURE_NAMES.length&&Array.isArray(candidate.means)&&candidate.means.length===FEATURE_NAMES.length&&Array.isArray(candidate.scales)&&candidate.scales.length===FEATURE_NAMES.length);
}
try{
 model=JSON.parse(fs.readFileSync(modelPath,"utf8"));
 if(model.models){
  for(const key of ["english","polish","combined"])if(!validModel(model.models[key]))throw new Error("Missing or incompatible "+key+" detector model");
 }else if(!validModel(model))throw new Error("Incompatible model feature schema");
}catch(error){if(error.code!=="ENOENT")console.error("Could not load trained AI detector model:",error.message);model=null;}
const POLISH_WORDS=new Set("nie się że oraz jest są był była było byli być może można trzeba warto ponieważ dlatego jednak więc wtedy teraz tutaj który która które którzy tego tej tych temu tym dla przez przy bez między podczas chociaż mimo zatem ponadto dodatkowo również także jak czy ale mam masz mamy macie mają mnie mój moja moje nas nasz nasza nasze ty wy was wam wasz wasza wasze on ona oni one jego jej ich im go ją".split(" "));
const ENGLISH_WORDS=new Set("the and that this with from have has had was were are is will would could should because there they their which what when where who how about into than then also just like not but can for".split(" "));
function detectLanguage(text){
 const tokens=String(text||"").toLowerCase().match(/\p{L}[\p{L}\p{M}'’-]*/gu)||[];
 const polishHits=tokens.filter(x=>POLISH_WORDS.has(x)).length;
 const englishHits=tokens.filter(x=>ENGLISH_WORDS.has(x)).length;
 const diacritics=(String(text||"").match(/[ąćęłńóśźż]/giu)||[]).length;
 if(diacritics>=2||polishHits>=2&&polishHits>=englishHits)return"polish";
 if(englishHits>=2&&englishHits>polishHits)return"english";
 return"combined";
}
function cosineSimilarity(a,b){const dot=a.reduce((s,v,i)=>s+v*b[i],0),na=Math.sqrt(a.reduce((s,v)=>s+v*v,0)),nb=Math.sqrt(b.reduce((s,v)=>s+v*v,0));return na&&nb?dot/(na*nb):0;}
function sigmoid(x){if(x>=0)return 1/(1+Math.exp(-x));const e=Math.exp(x);return e/(1+e);}
function analyzeText(text){
 const source=String(text||"").trim(),words=source.match(/\p{L}[\p{L}\p{M}'’-]*/gu)||[];
 if(words.length<35||source.length<180)return{rate:null,label:"Not enough text",note:"At least 35 words and 180 characters are needed for this experimental analysis.",signals:[],referenceSimilarity:null,modelTrained:Boolean(model),modelLanguage:null};
 const languageKey=detectLanguage(source);
 const selectedModel=model?(model.models?(model.models[languageKey]||model.models.combined):model):null;
 const languageLabel=languageKey==="polish"?"Polish":languageKey==="english"?"English":"Mixed / uncertain";
 const features=extractFeatures(source),similarity=cosineSimilarity(features,referenceProfile);let score,signals=[];
 if(selectedModel){
  let logit=selectedModel.intercept;
  const contributions=features.map((v,i)=>{const contribution=((v-selectedModel.means[i])/selectedModel.scales[i])*selectedModel.weights[i];logit+=contribution;return{name:FEATURE_NAMES[i],contribution};});
  score=sigmoid(logit);
  signals=contributions.filter(x=>x.contribution>0.12).sort((a,b)=>b.contribution-a.contribution).slice(0,5).map(x=>x.name.replace(/_/g," "));
  if(!signals.length)signals=["No strong learned AI-style signals"];
 }else{
  const transitions=Math.min(1,features[12]*4),markers=Math.min(1,(features[13]+features[14]+features[15]+features[16])*2);
  score=Math.min(.95,.08+similarity*.28+(1-Math.min(1,features[1]))*.12+transitions*.12+markers*.16+features[20]*.025);
  signals=["Fallback heuristic active; trained model is not installed"];
 }
 const rate=Math.round(score*100),cutoff=selectedModel&&Number.isFinite(selectedModel.threshold)?selectedModel.threshold:.5;
 return{
  rate,
  label:selectedModel?(score>=cutoff?"Above learned AI-style threshold":"Below learned AI-style threshold"):(rate>=70?"High AI-like score":rate>=45?"Moderate AI-like score":"Low AI-like score"),
  note:selectedModel?"Language-routed trained style classifier score; not a calibrated probability and not proof of AI authorship. Held-out results are corpus-specific, not guaranteed Discord accuracy.":"Fallback heuristic score, not a calibrated probability or proof of AI authorship.",
  signals,referenceSimilarity:Math.round(similarity*100),modelTrained:Boolean(selectedModel),modelLanguage:languageLabel,
  modelDataset:selectedModel?selectedModel.dataset.name:(model?model.dataset.name:null),
  modelMetrics:selectedModel?selectedModel.metrics:(model?model.metrics:null)
 };
}
module.exports={analyzeText,extractFeatures,detectLanguage,referenceCount:referenceTexts.length,modelLoaded:Boolean(model),featureCount:FEATURE_NAMES.length};

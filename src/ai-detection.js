const fs=require("node:fs");
const path=require("node:path");
const {extractFeatures,FEATURE_NAMES,detectLanguage}=require("./ai-features");
const corpusPath=path.join(__dirname,"..","data","ai-reference-corpus.json");
const modelPath=path.join(__dirname,"..","data","ai-model.json");
const referenceTexts=JSON.parse(fs.readFileSync(corpusPath,"utf8")).map(x=>x.text);
const referenceVectors=referenceTexts.map(extractFeatures);
const referenceProfile=referenceVectors[0].map((_,i)=>referenceVectors.reduce((s,v)=>s+v[i],0)/referenceVectors.length);
let model=null;
try{model=JSON.parse(fs.readFileSync(modelPath,"utf8"));if(!Array.isArray(model.weights)||model.weights.length!==FEATURE_NAMES.length||!Array.isArray(model.means)||model.means.length!==FEATURE_NAMES.length||!Array.isArray(model.scales)||model.scales.length!==FEATURE_NAMES.length)throw new Error("Incompatible model feature schema");}
catch(error){if(error.code!=="ENOENT")console.error("Could not load trained AI detector model:",error.message);}
function cosineSimilarity(a,b){const dot=a.reduce((s,v,i)=>s+v*b[i],0),na=Math.sqrt(a.reduce((s,v)=>s+v*v,0)),nb=Math.sqrt(b.reduce((s,v)=>s+v*v,0));return na&&nb?dot/(na*nb):0;}
function sigmoid(x){if(x>=0)return 1/(1+Math.exp(-x));const e=Math.exp(x);return e/(1+e);}
function analyzeText(text){
 const source=String(text||"").trim();
 const languageResult=detectLanguage(source);
 // Only confidently English messages are analyzed. Polish and uncertain/mixed text is left untouched.
 if(languageResult.language!=="English"){
  const polish=languageResult.language==="Polish";
  return{
   rate:null,
   label:polish?"Polish text — skipped":"Not confidently English — skipped",
   note:polish
    ?"This message appears to be Polish. It is left unchanged and excluded from AI detection and training."
    :"Only confidently English text is analyzed. This message is left unchanged and excluded from AI detection and training.",
   signals:[],
   language:languageResult.language,
   languageConfidence:languageResult.confidence,
   modelTrained:Boolean(model),
   referenceSimilarity:null
  };
 }
 const words=source.match(/\p{L}[\p{L}\p{M}'’-]*/gu)||[];
 if(words.length<35||source.length<180)return{rate:null,label:"Not enough text",note:"At least 35 words and 180 characters are needed for this experimental analysis.",signals:[],referenceSimilarity:null,modelTrained:Boolean(model),language:"English",languageConfidence:languageResult.confidence};
 const features=extractFeatures(source),similarity=cosineSimilarity(features,referenceProfile);let score,signals=[];
 if(model){let logit=model.intercept;const contributions=features.map((v,i)=>{const c=((v-model.means[i])/model.scales[i])*model.weights[i];logit+=c;return{name:FEATURE_NAMES[i],contribution:c};});score=sigmoid(logit);signals=contributions.filter(x=>x.contribution>0.12).sort((a,b)=>b.contribution-a.contribution).slice(0,5).map(x=>x.name.replace(/_/g," "));if(!signals.length)signals=["No strong learned AI-style signals"];}
 else{const transitions=Math.min(1,features[12]*4),markers=Math.min(1,(features[13]+features[14]+features[15]+features[16])*2);score=Math.min(.95,.08+similarity*.28+(1-Math.min(1,features[1]))*.12+transitions*.12+markers*.16+features[20]*.025);signals=["Fallback heuristic active; trained model is not installed"];}
 const rate=Math.round(score*100);
 const cutoff=model&&Number.isFinite(model.threshold)?model.threshold:0.5;
 return{rate,label:model?(score>=cutoff?"Above learned AI-style threshold":"Below learned AI-style threshold"):(rate>=70?"High AI-like score":rate>=45?"Moderate AI-like score":"Low AI-like score"),note:model?"Trained style classifier score, not proof of AI authorship. Performance depends on similarity between this message and the training data.":"Fallback heuristic score, not a calibrated probability or proof of AI authorship.",signals,referenceSimilarity:Math.round(similarity*100),modelTrained:Boolean(model),modelDataset:model?model.dataset.name:null,modelMetrics:model?model.metrics:null,language:"English",languageConfidence:languageResult.confidence};
}
module.exports={analyzeText,extractFeatures,detectLanguage,referenceCount:referenceTexts.length,modelLoaded:Boolean(model),featureCount:FEATURE_NAMES.length};

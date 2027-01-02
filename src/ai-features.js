const STOP_WORDS = new Set(("a an the and or but if then than so because as at by for from in into of on onto to with without is are was were be been being am do does did have has had can could may might must shall should will would i me my mine we us our you your yours he him his she her hers it its they them their theirs this that these those there here who whom which what when where why how").split(" "));
const MARKERS = {
  transitions: ["however","moreover","furthermore","additionally","consequently","nevertheless","nonetheless","therefore","thus","ultimately","in addition","as a result","on the other hand"],
  hedging: ["may","might","could","would","potentially","possibly","perhaps","generally","typically","often","in some cases","it seems"],
  framing: ["one of the","another important","it is important to","it is worth noting","plays an important role","this highlights","this suggests","in many ways","the key is"],
  conclusions: ["in conclusion","to conclude","to summarize","in summary","overall","taken together","ultimately","in the end"],
  contrast: ["although","whereas","rather than","not only","at the same time","even though","while","despite"],
  examples: ["for example","for instance","such as","including"]
};
const FEATURE_NAMES = [
 "mean_sentence_length","sentence_length_variation","paragraph_length_variation","mean_paragraph_length",
 "type_token_ratio","hapax_ratio","mean_word_length","stopword_ratio","first_person_density","second_person_density",
 "third_person_density","contraction_density","transition_marker_density","hedging_marker_density","framing_marker_density",
 "conclusion_marker_density","contrast_marker_density","example_marker_density","semicolon_density","colon_density",
 "dash_density","parenthesis_density","comma_density","question_exclamation_density","repeated_ngram_density",
 "sentence_transition_starts","passive_voice_density","number_density"
];

const ENGLISH_MARKERS = new Set(("the is are was were be been being am and or but if then than because as at by for from in into of on onto to with without this that these those there here who whom which what when where why how i me my mine we us our you your yours he him his she her hers it its they them their theirs have has had do does did can could may might must shall should will would not no yes about after before again all any each few more most other some such only own same so too very").split(" "));
const POLISH_MARKERS = new Set(("jest są było była byli być będę będzie będą mam masz ma mamy macie mają miał miała mieli mieć nie się że jak ale albo oraz ponieważ dlatego więc już tylko bardzo może mogą można który która które którzy czego czegoś czy dla jako tego tej ten ta to tu tam nad pod przy przez bez od do ze za po na w we z o u ich jego jej nimi nam wam sobie siebie mnie ciebie was mnie mój moja moje twoj twoja twoje nasz nasza nasze wasz wasza wasze kto co gdzie kiedy dlaczego ile jaki jaka jakie jakieś każdy każda każde także jednak").split(" "));
const POLISH_DIACRITICS = /[ąćęłńóśźż]/i;

function tokenize(text) { return String(text || "").toLowerCase().match(/\p{L}[\p{L}\p{M}'’-]*/gu) || []; }

// Conservative language gate: only confidently English text reaches the AI-style classifier.
// Polish and uncertain/mixed text is skipped rather than modified or used for training.
function detectLanguage(text) {
 const source=String(text||"").trim();
 if(!source)return {language:"unknown",confidence:0,englishMarkers:0,polishMarkers:0,polishDiacritics:0};
 const tokens=tokenize(source);
 let englishMarkers=0,polishMarkers=0;
 for(const token of tokens){if(ENGLISH_MARKERS.has(token))englishMarkers++;if(POLISH_MARKERS.has(token))polishMarkers++;}
 const polishDiacritics=(source.match(/[ąćęłńóśźż]/gi)||[]).length;
 if(polishDiacritics>0 || (polishMarkers>=2 && polishMarkers>=englishMarkers*0.5)){
  return {language:"Polish",confidence:Math.min(0.99,0.65+polishDiacritics*0.04+polishMarkers*0.03),englishMarkers,polishMarkers,polishDiacritics};
 }
 if(englishMarkers>=2 && englishMarkers>polishMarkers){
  return {language:"English",confidence:Math.min(0.99,0.60+Math.min(englishMarkers,8)*0.045),englishMarkers,polishMarkers,polishDiacritics};
 }
 return {language:"unknown",confidence:0,englishMarkers,polishMarkers,polishDiacritics};
}

function variation(values) {
 if (values.length < 2) return 0;
 const mean=values.reduce((a,b)=>a+b,0)/values.length;
 if (!mean) return 0;
 return Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length)/mean;
}
function countPhrase(tokens, phrase) {
 const needle=phrase.toLowerCase().split(/\s+/); let count=0;
 for(let i=0;i<=tokens.length-needle.length;i++){let ok=true;for(let j=0;j<needle.length;j++){if(tokens[i+j]!==needle[j]){ok=false;break;}}if(ok)count++;}
 return count;
}
function markerDensity(tokens, phrases) { return phrases.reduce((sum,p)=>sum+countPhrase(tokens,p),0)*100/Math.max(tokens.length,1); }
function countRegex(source, regex) { return (source.match(regex)||[]).length; }
function extractFeatures(text) {
 const source=String(text||"").trim(), tokens=tokenize(source), words=Math.max(tokens.length,1);
 const sentenceTokens=(source.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[]).map(s=>tokenize(s));
 const sentenceLengths=sentenceTokens.map(s=>s.length).filter(Boolean);
 const paragraphs=source.split(/\n\s*\n/).map(p=>tokenize(p).length).filter(Boolean);
 const frequencies=new Map(); for(const word of tokens)frequencies.set(word,(frequencies.get(word)||0)+1);
 let repeatedNgrams=0;
 for(const n of [2,3]){const seen=new Map();for(let i=0;i<=tokens.length-n;i++){const gram=tokens.slice(i,i+n).join(" ");seen.set(gram,(seen.get(gram)||0)+1);}for(const c of seen.values())if(c>1)repeatedNgrams+=c-1;}
 const stopCount=tokens.filter(w=>STOP_WORDS.has(w)).length;
 const countSet=list=>tokens.filter(w=>list.includes(w)).length;
 const starts=sentenceTokens.map(s=>s[0]).filter(Boolean);
 const transitionStarts=starts.filter(w=>["however","moreover","furthermore","additionally","therefore","ultimately","nevertheless","consequently","overall"].includes(w)).length;
 const perHundred=n=>n*100/words;
 return [
  Math.min(1,sentenceLengths.reduce((a,b)=>a+b,0)/Math.max(sentenceLengths.length,1)/40),
  Math.min(2,variation(sentenceLengths)),Math.min(2,variation(paragraphs)),
  Math.min(1,paragraphs.reduce((a,b)=>a+b,0)/Math.max(paragraphs.length,1)/120),
  new Set(tokens).size/words,[...frequencies.values()].filter(c=>c===1).length/words,
  Math.min(1,tokens.reduce((s,w)=>s+w.length,0)/words/10),stopCount/words,
  perHundred(countSet(["i","me","my","mine","we","us","our","ours"])),
  perHundred(countSet(["you","your","yours"])),
  perHundred(countSet(["he","him","his","she","her","hers","they","them","their","theirs","it","its"])),
  perHundred(countRegex(source,/\b[\p{L}]+['’][\p{L}]+\b/gu)),
  markerDensity(tokens,MARKERS.transitions),markerDensity(tokens,MARKERS.hedging),
  markerDensity(tokens,MARKERS.framing),markerDensity(tokens,MARKERS.conclusions),
  markerDensity(tokens,MARKERS.contrast),markerDensity(tokens,MARKERS.examples),
  perHundred(countRegex(source,/;/g)),perHundred(countRegex(source,/:/g)),
  perHundred(countRegex(source,/[—–]/g)),perHundred(countRegex(source,/[()[\]{}]/g)),
  perHundred(countRegex(source,/,/g)),perHundred(countRegex(source,/[?!]/g)),
  Math.min(1,repeatedNgrams/words),transitionStarts/Math.max(starts.length,1),
  perHundred(countRegex(source,/\b(?:am|is|are|was|were|be|been|being)\s+[\p{L}]+\b/giu)),
  perHundred(countRegex(source,/\b\d+(?:[.,]\d+)?\b/g))
 ];
}
module.exports={FEATURE_NAMES,extractFeatures,tokenize,detectLanguage};

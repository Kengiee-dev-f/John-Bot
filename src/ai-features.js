const STOP_WORDS = new Set(("a an the and or but if then than so because as at by for from in into of on onto to with without is are was were be been being am do does did have has had can could may might must shall should will would i me my mine we us our you your yours he him his she her hers it its they them their theirs this that these those there here who whom which what when where why how a aby albo ale ani bo bez dla do czy co czego czemu gdzie jaki jaka jakie jak jako jest są był była było byli być mam masz ma mamy macie mają mnie mi mój moja moje moi my nas nam nasz nasza nasze nasi ty cię ciebie tobie twój twoja twoje wy was wam wasz wasza wasze on ona ono oni one jego jej ich im go ją ten ta te tego tej tym tych tak nie się sobie swój swoje swoja swoje który która które którzy któraż oraz lub niż nad pod przed przez przy po od ze za o u w we na no już też tylko jeszcze bardzo może mogą mogę możesz można trzeba warto ponieważ dlatego jednak więc wtedy teraz tutaj tam kiedy gdzie jak kto czym czyż czyżby właśnie oraz czyli także ponadto dodatkowo niemniej chociaż mimo podczas między".split(" "));
const MARKERS = {
  transitions: ["however","moreover","furthermore","additionally","consequently","nevertheless","nonetheless","therefore","thus","ultimately","in addition","as a result","on the other hand","jednak","ponadto","dodatkowo","w konsekwencji","w rezultacie","zatem","dlatego","niemniej","mimo to","z drugiej strony","ostatecznie","w związku z tym"],
  hedging: ["may","might","could","would","potentially","possibly","perhaps","generally","typically","often","in some cases","może","mogłoby","prawdopodobnie","być może","zazwyczaj","często","w niektórych przypadkach","wydaje się","możliwe że"],
  framing: ["one of the","another important","it is important to","it is worth noting","plays an important role","this highlights","this suggests","in many ways","the key is","warto zauważyć","należy pamiętać","istotne jest","odgrywa ważną rolę","kluczowe jest","to pokazuje","to sugeruje"],
  conclusions: ["in conclusion","to conclude","to summarize","in summary","overall","taken together","ultimately","in the end","podsumowując","reasumując","w skrócie","ogólnie rzecz biorąc","ostatecznie","na zakończenie"],
  contrast: ["although","whereas","rather than","not only","at the same time","even though","while","despite","chociaż","mimo że","natomiast","podczas gdy","zamiast","z kolei"],
  examples: ["for example","for instance","such as","including","na przykład","przykładowo","między innymi","takie jak"]
};
const FEATURE_NAMES = [
 "mean_sentence_length","sentence_length_variation","paragraph_length_variation","mean_paragraph_length",
 "type_token_ratio","hapax_ratio","mean_word_length","stopword_ratio","first_person_density","second_person_density",
 "third_person_density","contraction_density","transition_marker_density","hedging_marker_density","framing_marker_density",
 "conclusion_marker_density","contrast_marker_density","example_marker_density","semicolon_density","colon_density",
 "dash_density","parenthesis_density","comma_density","question_exclamation_density","repeated_ngram_density",
 "sentence_transition_starts","passive_voice_density","number_density"
];
function tokenize(text) { return String(text || "").toLowerCase().match(/\p{L}[\p{L}\p{M}'’-]*/gu) || []; }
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
 const transitionStarts=starts.filter(w=>["however","moreover","furthermore","additionally","therefore","ultimately","nevertheless","consequently","overall","jednak","ponadto","dodatkowo","dlatego","zatem","niemniej","ostatecznie","podsumowując"].includes(w)).length;
 const perHundred=n=>n*100/words;
 return [
  Math.min(1,sentenceLengths.reduce((a,b)=>a+b,0)/Math.max(sentenceLengths.length,1)/40),
  Math.min(2,variation(sentenceLengths)),Math.min(2,variation(paragraphs)),
  Math.min(1,paragraphs.reduce((a,b)=>a+b,0)/Math.max(paragraphs.length,1)/120),
  new Set(tokens).size/words,[...frequencies.values()].filter(c=>c===1).length/words,
  Math.min(1,tokens.reduce((s,w)=>s+w.length,0)/words/10),stopCount/words,
  perHundred(countSet(["i","me","my","mine","we","us","our","ours","ja","mnie","mi","mój","moja","moje","my","nas","nam","nasz","nasza","nasze"])),
  perHundred(countSet(["you","your","yours","ty","cię","ciebie","tobie","twój","twoja","twoje","wy","was","wam","wasz","wasza","wasze"])),
  perHundred(countSet(["he","him","his","she","her","hers","they","them","their","theirs","it","its","on","ona","ono","oni","one","jego","jej","ich","im","go","ją"])),
  perHundred(countRegex(source,/\b[\p{L}]+['’][\p{L}]+\b/gu)),
  markerDensity(tokens,MARKERS.transitions),markerDensity(tokens,MARKERS.hedging),
  markerDensity(tokens,MARKERS.framing),markerDensity(tokens,MARKERS.conclusions),
  markerDensity(tokens,MARKERS.contrast),markerDensity(tokens,MARKERS.examples),
  perHundred(countRegex(source,/;/g)),perHundred(countRegex(source,/:/g)),
  perHundred(countRegex(source,/[—–]/g)),perHundred(countRegex(source,/[()[\]{}]/g)),
  perHundred(countRegex(source,/,/g)),perHundred(countRegex(source,/[?!]/g)),
  Math.min(1,repeatedNgrams/words),transitionStarts/Math.max(starts.length,1),
  perHundred(countRegex(source,/\b(?:am|is|are|was|were|be|been|being)\s+[\p{L}]+\b|\b(?:został|została|zostało|zostali|zostaną|jest|są)\s+[\p{L}]+\b/giu)),
  perHundred(countRegex(source,/\b\d+(?:[.,]\d+)?\b/g))
 ];
}
module.exports={FEATURE_NAMES,extractFeatures,tokenize};

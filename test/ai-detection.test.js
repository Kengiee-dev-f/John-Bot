const test=require("node:test");
const assert=require("node:assert/strict");
const {analyzeText,extractFeatures,detectLanguage,referenceCount,featureCount}=require("../src/ai-detection");
const sample="People often change their plans when circumstances shift. However, this does not mean that every unexpected event is harmful. In many ways, the experience may create another opportunity to learn, although the result depends on the choices people make. A useful response is to consider the available options, recognise the limits of the situation, and decide what can reasonably be done next. Ultimately, progress comes from repeated decisions rather than a single dramatic moment.";
test("loads thirty varied reference texts",()=>assert.equal(referenceCount,30));
test("extracts the complete feature vector",()=>{const f=extractFeatures(sample);assert.equal(f.length,featureCount);assert.equal(featureCount,28);assert.ok(f.every(Number.isFinite));});
test("Unicode tokenization handles Polish and English",()=>{const f=extractFeatures("Zażółć gęślą jaźń — however, this is a sentence.");assert.equal(f.length,28);assert.ok(f.every(Number.isFinite));});
test("returns not enough text for short messages",()=>{const r=analyzeText("This is a short message.");assert.equal(r.rate,null);assert.equal(r.label,"Not enough text");});
test("returns a bounded score for longer text",()=>{const r=analyzeText(sample.repeat(3));assert.ok(Number.isInteger(r.rate));assert.ok(r.rate>=0&&r.rate<=100);assert.ok(Array.isArray(r.signals));assert.ok(Number.isInteger(r.referenceSimilarity));assert.match(r.note,/proof of AI authorship/i);});
test("em dash is one feature and never proof of AI authorship",()=>{const plain=extractFeatures(sample.repeat(3)),dashed=extractFeatures((sample+" — ").repeat(3));assert.ok(dashed[20]>plain[20]);});

test("routes Polish, English and uncertain text to the matching model family",()=>{
 assert.equal(detectLanguage("Nie wiem, czy to działa, ponieważ mam problem."),"polish");
 assert.equal(detectLanguage("The system works because the result is clear."),"english");
 assert.equal(detectLanguage("wordnumber one two three four five six"),"combined");
});
test("reports the selected language-specific model",()=>{
 const polish=analyzeText(("Nie wiem, czy to działa, ponieważ mam problem. Warto sprawdzić, co się stało. ").repeat(4));
 const english=analyzeText((sample+" ").repeat(4));
 assert.equal(polish.modelLanguage,"Polish");
 assert.equal(english.modelLanguage,"English");
 assert.equal(polish.modelTrained,true);
 assert.equal(english.modelTrained,true);
});

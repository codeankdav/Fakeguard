import test from "node:test";
import assert from "node:assert/strict";
import { structuredCandidates, extractNistBoilingPoint, extractOlympicEdition, olympicEditionUrl, extractWorldBankArea, capitalCountry, extractWorldBankCapital, isInstitutionalReference } from "./structured-public.ts";

test("normal boiling-point source selects public labelled table values and converts Kelvin",()=>{
 const claim="Pure ethanol boils at approximately 78 degrees Celsius at standard atmospheric pressure.";
 const candidate=structuredCandidates(claim)[0];
 assert.equal(new URL(candidate.url).searchParams.get("Name"),"ethanol");
 const html='<html><title>Ethanol</title><table><tr><td>T<sub>boil</sub></td><td>351.5 ± 0.2</td><td>K</td><td>AVG</td><td>N/A</td><td>Average</td></tr></table></html>';
 assert.match(extractNistBoilingPoint(html),/351\.5 ± 0\.2 K/);assert.match(extractNistBoilingPoint(html),/78\.35 °C/);
 assert.equal(extractNistBoilingPoint('<title>Unknown</title>'),"");
});
test("Olympic host claims use the cited edition overview, not an unrelated event table",()=>{
 assert.equal(olympicEditionUrl("https://www.olympedia.org/editions/99/sports/ATH","The Olympic Games were hosted in Rome."),"https://www.olympedia.org/editions/99");
 assert.equal(olympicEditionUrl("https://www.olympedia.org.evil.example/editions/99","The Olympic Games were hosted in Rome."),undefined);
 assert.equal(olympicEditionUrl("https://www.olympedia.org/editions/99/sports/ATH","The Olympic athlete won a medal."),undefined);
 assert.match(extractOlympicEdition('<h1>Summer Olympics</h1><table><tr><td>Host city</td><td>Rome</td></tr></table>'),/Host city: Rome/);
});
test("surface-area ranking excludes regional aggregates and refuses insufficient coverage",()=>{
 const codes:string[]=[];const names=new Intl.DisplayNames(["en"],{type:"region",fallback:"none"});for(let a=65;a<=90;a++)for(let b=65;b<=90;b++){const code=String.fromCharCode(a,b);if(names.of(code)&&!["EU","UN","EZ","QO"].includes(code))codes.push(code);}
 const rows=codes.slice(0,190).map((id,i)=>({country:{id,value:`Region ${id}`},indicator:{id:"AG.SRF.TOTL.K2"},date:"2024",value:1000-i}));
 rows.push({country:{id:"EU",value:"European Union"},indicator:{id:"AG.SRF.TOTL.K2"},date:"2024",value:100000});
 const result=extractWorldBankArea(JSON.stringify([{pages:1},rows]),`Region ${codes[0]} is the largest country by total area.`);
 assert.match(result,/Rank calculated among 190 reporting countries and territories/);assert.match(result,new RegExp(`1\\. Region ${codes[0]}`));assert.doesNotMatch(result,/European Union/);
 assert.equal(extractWorldBankArea(JSON.stringify([{pages:1},rows.slice(0,2)]),"Region AA is the largest country by area."),"");
});

test('planetary reference discovery selects official NASA facts pages across the solar system',()=>{
 const planets=['Mercury','Venus','Earth','Mars','Jupiter','Saturn','Uranus','Neptune'];
 for(const planet of planets){const result=structuredCandidates(`${planet} has a particular orbital period.`);assert.equal(result.length,1);assert.equal(new URL(result[0].url).hostname,'science.nasa.gov');assert.match(new URL(result[0].url).pathname,new RegExp(`^/${planet.toLowerCase()}/.*facts/`));}
 assert.equal(structuredCandidates('Mars mission spacecraft landed in 2021.').length,0);
 assert.equal(structuredCandidates('Mercury is a chemical element.').length,0);
});


test('capital discovery uses country metadata independent of claimed city',()=>{
  const claim='Toronto is the official national capital city of Canada.';
  const country=capitalCountry(claim)!;
  assert.deepEqual(country,{code:'CA',name:'Canada'});
  assert.equal(structuredCandidates(claim)[0].url,'https://api.worldbank.org/v2/country/CA?format=json');
  assert.match(extractWorldBankCapital(JSON.stringify([{},[{name:'Canada',iso2Code:'CA',capitalCity:'Ottawa'}]]),country),/Capital city: Ottawa/);
  assert.equal(extractWorldBankCapital(JSON.stringify([{},[{name:'Mexico',iso2Code:'MX',capitalCity:'Mexico City'}]]),country),'');
});
test('institutional sources are fixed public candidates without verdict data',()=>{
  const [candidate]=structuredCandidates('The United Nations has a particular membership structure.');
  assert.equal(candidate.url,'https://www.un.org/about-us');
  assert.equal(isInstitutionalReference(candidate.url),true);
  assert.equal(isInstitutionalReference('https://www.un.org.evil.test/about-us'),false);
});

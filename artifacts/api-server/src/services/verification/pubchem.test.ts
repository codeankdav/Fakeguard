import test from "node:test";
import assert from "node:assert/strict";
import { PERIODIC_TABLE_URL, periodicTableCandidate, selectPeriodicTableRows } from "./pubchem.ts";

test("periodic-table evidence preserves actual labelled rows for any mentioned element",()=>{
 const table=JSON.stringify({Table:{Columns:{Column:["AtomicNumber","Symbol","Name","AtomicWeight"]},Row:[{Cell:["8","O","Oxygen","15.999"]},{Cell:["10","Ne","Neon","20.180"]}]}});
 assert.equal(periodicTableCandidate("The chemical symbol for oxygen is Ne.")?.url,PERIODIC_TABLE_URL);
 assert.equal(periodicTableCandidate("The city opened a new bridge."),undefined);
 assert.equal(selectPeriodicTableRows(table,"The chemical symbol for oxygen is Ne."),"Name: Oxygen; Symbol: O; AtomicNumber: 8; AtomicWeight: 15.999");
 assert.equal(selectPeriodicTableRows(table,"A nonexistent substance"),"");
 assert.throws(()=>selectPeriodicTableRows("{}","oxygen"));
});

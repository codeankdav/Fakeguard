import test from "node:test";
import assert from "node:assert/strict";
import { QueryClient } from "@tanstack/react-query";
import { retryHistoryRead, historyRetryDelay, historyErrorMessage } from "./history-query.ts";

test("history recovers after two transient failures without a reload", async () => {
  const client = new QueryClient(); let calls = 0;
  try {
    const data = await client.fetchQuery({ queryKey: ["history", "owner-a"], retry: retryHistoryRead, retryDelay: 0, queryFn: async () => {
      calls++; if (calls < 3) throw Object.assign(new Error("temporary"), {status:503});
      return [{id:1}];
    }});
    assert.equal(calls,3); assert.deepEqual(data,[{id:1}]);
  } finally { client.clear(); }
});
test("failed refresh preserves cached records and never shares another owner's cache", async () => {
  const client = new QueryClient(); client.setQueryData(["history","owner-a"],[{id:1}]);
  try {
    await assert.rejects(client.fetchQuery({queryKey:["history","owner-a"], retry:false, queryFn:async()=>{throw new Error("offline");}}));
    assert.deepEqual(client.getQueryData(["history","owner-a"]),[{id:1}]);
    assert.equal(client.getQueryData(["history","owner-b"]),undefined);
  } finally {client.clear();}
});
test("retries are bounded and do not retry permanent auth failures or cancellation",()=>{
  for(const status of [400,401,403,404,422]) assert.equal(retryHistoryRead(0,{status}),false);
  for(const status of [408,429,500,502,503,504]) assert.equal(retryHistoryRead(2,{status}),true);
  assert.equal(retryHistoryRead(3,{status:503}),false);
  assert.equal(retryHistoryRead(0,new DOMException("cancelled","AbortError")),false);
  assert.equal(historyRetryDelay(1,{}),2000);
  assert.equal(historyRetryDelay(0,{headers:new Headers({'Retry-After':'10'})}),10000);
  assert.match(historyErrorMessage({status:401}),/Sign in again/);
});

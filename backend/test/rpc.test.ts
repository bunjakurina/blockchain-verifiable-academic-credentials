// Read-only RPC gateway: the filter decides what may reach the Besu node. No network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { rpcProblem } from "../src/routes/network.ts";

const CREDENTIAL_REGISTRY = "0xe7f1725e7734ce288f8367e1bb143e90bb3f0512";
const CONTRACTS = [
  "0x5fbdb2315678afecb367f032d93f642f64180aa3",
  CREDENTIAL_REGISTRY,
  "0x9fe46736679d2d9a65f0992f2272de9f3c7fa6e0",
];

test("1. eth_call to one of our contracts and plain reads are allowed", () => {
  const call = {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_call",
    params: [{ to: "0xE7f1725E7734CE288F8367e1Bb143E90bb3F0512", data: "0x" }, "latest"],
  };
  assert.equal(rpcProblem(call, CONTRACTS), null);
  assert.equal(rpcProblem({ jsonrpc: "2.0", id: 2, method: "eth_blockNumber", params: [] }, CONTRACTS), null);
  assert.equal(rpcProblem({ jsonrpc: "2.0", id: 3, method: "eth_getTransactionReceipt", params: ["0x01"] }, CONTRACTS), null);
});

test("2. eth_call to another address is refused", () => {
  const call = {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_call",
    params: [{ to: "0x000000000000000000000000000000000000dEaD", data: "0x" }, "latest"],
  };
  assert.match(rpcProblem(call, CONTRACTS) ?? "", /vetëm drejt kontratave/);
  assert.ok(rpcProblem({ jsonrpc: "2.0", id: 2, method: "eth_call", params: [] }, CONTRACTS));
});

test("3. eth_sendRawTransaction and other write or admin methods are refused", () => {
  for (const method of ["eth_sendRawTransaction", "eth_sendTransaction", "admin_addPeer", "eth_getLogs"]) {
    assert.match(rpcProblem({ jsonrpc: "2.0", id: 1, method, params: [] }, CONTRACTS) ?? "", /nuk lejohet/, method);
  }
  assert.ok(rpcProblem({ id: 1, method: "eth_blockNumber" }, CONTRACTS), "missing jsonrpc 2.0");
});

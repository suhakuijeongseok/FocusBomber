const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function storageArea(initial = {}) {
  const state = { ...initial };
  return {
    state,
    async get(keys) {
      if (keys === null) return { ...state };
      if (typeof keys === "string") return { [keys]: state[keys] };
      return Object.fromEntries(Object.entries(keys).map(([key, fallback]) => [key, state[key] ?? fallback]));
    },
    async set(values) { Object.assign(state, values); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete state[key]; }
  };
}

const local = storageArea();
const session = storageArea();
let messageListener;
const event = () => ({ addListener() {} });
const chrome = {
  storage: { local, session, onChanged: event() },
  runtime: {
    onMessage: { addListener(listener) { messageListener = listener; } },
    onInstalled: event(),
    onStartup: event(),
    async sendMessage() {}
  },
  permissions: { onAdded: event() },
  tabs: { onRemoved: event() },
  scripting: {},
  offscreen: {}
};

vm.runInNewContext(fs.readFileSync("background.js", "utf8"), { chrome, Promise, Set });

async function visit(tabId, date = "2026-12-02", ruleId = "youtube") {
  return messageListener(
    { type: "focus-bomber-register-visit", date, ruleId },
    { tab: { id: tabId } }
  );
}

(async () => {
  assert.equal((await visit(1)).count, 1, "첫 탭은 첫 접속으로 계산한다");
  assert.equal((await visit(1)).count, 1, "같은 탭의 새로고침은 중복 계산하지 않는다");
  assert.equal((await visit(2)).count, 2, "새 탭은 새 접속으로 계산한다");
  assert.equal((await visit(3)).count, 3, "제한 횟수까지는 허용한다");
  const fourth = (await visit(4)).count;
  assert.equal(fourth, 4, "네 번째 새 탭은 네 번째 접속이다");
  assert.equal(fourth > 3, true, "3회 제한은 네 번째 접속부터 차단한다");
  assert.equal((await visit(4, "2026-12-03")).count, 1, "날짜가 바뀌면 접속 횟수를 새로 계산한다");
  console.log("visit-limit tests: PASS");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

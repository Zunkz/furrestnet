// Usage tab of the admin panel: how much of Cloudflare's free plan is used.
// The files are counted in the bucket itself. Requests, reads and writes are only known to
// Cloudflare, so those need two secrets: CF_ACCOUNT_ID, and CF_USAGE_TOKEN, a token that may do
// nothing but read (Account > Account Analytics > Read). The numbers are for the whole account,
// like the limits. https://developers.cloudflare.com/workers/platform/pricing/ and /r2/pricing/
import { describeAnalytics } from "./analytics.js";
import { groupName } from "./files.js";

const LIMITS = { requests: 100000, bytes: 10e9, writes: 1e6, reads: 10e6 };
const API = "https://api.cloudflare.com/client/v4/graphql";
const DAY = 864e5;
const FRESH = 5 * 60000; // counting the files is a few writes itself
const MAX_PAGES = 100; // 1000 files a page

let kept = { at: 0 };

async function countFiles(env) {
  const groups = {};
  const all = { files: 0, bytes: 0 };
  let cursor;
  let pages = 0;
  do {
    const page = await env.ASSET_STORE.list({ cursor, limit: 1000 });
    for (const { key, size } of page.objects) {
      const name = groupName(key);
      const group = groups[name] || (groups[name] = { name, files: 0, bytes: 0 });
      group.files++;
      group.bytes += size;
      all.files++;
      all.bytes += size;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor && ++pages < MAX_PAGES);
  return { ...all, groups: Object.values(groups).sort((a, b) => b.bytes - a.bytes) };
}

// one part of the account's numbers, throws with what Cloudflare says is wrong
async function ask(env, fields, from) {
  const res = await fetch(API, {
    method: "POST",
    headers: {
      authorization: "Bearer " + env.CF_USAGE_TOKEN.trim(),
      "content-type": "application/json",
    },
    body: JSON.stringify({
      query:
        "query ($account: string!, $from: Time!, $to: Time!) { viewer { accounts(filter: { accountTag: $account }) { " +
        fields +
        " } } }",
      variables: {
        account: env.CF_ACCOUNT_ID.trim(),
        from: new Date(from).toISOString(),
        to: new Date().toISOString(),
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  const got = await res.json().catch(() => ({}));
  const wrong = got.errors && got.errors[0];
  if (!res.ok || wrong) throw new Error((wrong && wrong.message) || "Error " + res.status);
  const account = got.data && got.data.viewer.accounts[0];
  if (!account) throw new Error("No such account");
  return Object.values(account)[0];
}

const TIME = "filter: { datetime_geq: $from, datetime_leq: $to }";
const perDay = (env, days, today) =>
  ask(
    env,
    `workersInvocationsAdaptive(limit: 1000, ${TIME}) { sum { requests } dimensions { date } }`,
    today - (days - 1) * DAY
  ).then((rows) => {
    const count = {};
    for (const row of rows)
      count[row.dimensions.date] = (count[row.dimensions.date] || 0) + row.sum.requests;
    return Array.from({ length: days }, (_, at) => {
      const date = new Date(today - (days - 1 - at) * DAY).toISOString().slice(0, 10);
      return { date, views: count[date] || 0 };
    });
  });

async function fromCloudflare(env) {
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const [requests, actions, stored, series] = await Promise.allSettled([
    ask(env, `workersInvocationsAdaptive(limit: 1000, ${TIME}) { sum { requests errors } }`, today),
    ask(
      env,
      `r2OperationsAdaptiveGroups(limit: 1000, ${TIME}) { sum { requests } dimensions { actionType } }`,
      month
    ),
    ask(
      env,
      `r2StorageAdaptiveGroups(limit: 1000, ${TIME}) { max { payloadSize metadataSize } dimensions { bucketName } }`,
      Date.now() - 2 * DAY
    ),
    // some accounts can't look back that far
    perDay(env, 30, today).catch(() => perDay(env, 7, today)),
  ]);
  const add = (rows, of) => rows.reduce((sum, row) => sum + of(row), 0);
  const kind = (row) => {
    const name = row.dimensions.actionType;
    if (/^(Delete|Abort)/.test(name)) return "free";
    return /^(Get|Head|UsageSummary)/.test(name) ? "reads" : "writes";
  };
  const of = (part, fn) => (part.status === "fulfilled" ? fn(part.value) : null);
  const operations = (which) =>
    of(actions, (rows) =>
      add(
        rows.filter((row) => kind(row) === which),
        (row) => row.sum.requests
      )
    );
  const failed = [requests, actions].find((part) => part.status === "rejected");
  return {
    error: failed ? String(failed.reason.message).slice(0, 200) : "",
    requests: of(requests, (rows) => add(rows, (row) => row.sum.requests)),
    errors: of(requests, (rows) => add(rows, (row) => row.sum.errors)),
    writes: operations("writes"),
    reads: operations("reads"),
    bytes: of(stored, (rows) => add(rows, (row) => row.max.payloadSize + row.max.metadataSize)),
    series: of(series, (days) => days),
  };
}

/* GET /api/admin/usage */
export async function describeUsage(env, again) {
  const keys = !!(env.CF_ACCOUNT_ID && env.CF_USAGE_TOKEN);
  if (!kept.data || again || kept.keys !== keys || Date.now() - kept.at > FRESH) {
    const [files, views, cloud] = await Promise.all([
      countFiles(env),
      describeAnalytics(env, 30).catch(() => null),
      keys ? fromCloudflare(env) : null,
    ]);
    kept = {
      at: Date.now(),
      keys,
      data: {
        ...files,
        ...cloud,
        // the bucket is counted now, Cloudflare's number can have other buckets in it
        bytes: Math.max(files.bytes, (cloud && cloud.bytes) || 0),
        views: views && { today: views.today, days: views.total },
        limits: LIMITS,
        keys,
        at: Date.now(),
      },
    };
  }
  return kept.data;
}

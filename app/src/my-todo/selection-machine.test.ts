import { expect, test } from "bun:test"
import { OpenCode } from "@opencode/client/promise"
import { selection, transition } from "./selection-machine"

const endpoint = { url: "http://opencode.local" }

const project = { id: "P", time: { created: 1, active: 1, updated: 7 } }

const target = selection(endpoint, project)

const choose = { type: "choose", target, current: target } as const

test("an open picker cannot adopt a different revision, project or endpoint", () => {
  const row = { ...project, time: { ...project.time } }
  const opened = selection(endpoint, row)
  row.time.updated++

  for (const current of [
    selection(endpoint, row),
    selection(endpoint, { ...project, id: "Q" }),
    selection({ ...endpoint }, project),
  ]) {
    expect(transition({ type: "ready" }, { type: "choose", target: opened, current })).toEqual({ type: "changed" })
  }

  const missing = selection(endpoint, { ...project, time: { ...project.time, updated: NaN } })
  expect(transition({ type: "ready" }, { type: "choose", target: missing, current: missing })).toEqual({
    type: "changed",
  })
})

test("the SDK sends the displayed revision and only a 412 retires the choice", async () => {
  const saving = transition({ type: "ready" }, choose)

  if (saving.type !== "saving") throw Error("Expected a save")
  expect(transition(saving, choose)).toBe(saving)

  for (const status of [412, 403, 500, 0]) {
    const seen: (string | null)[] = []

    const api = OpenCode.make({
      baseUrl: "http://opencode.local",
      fetch: Object.assign(
        async (url: RequestInfo | URL, init?: RequestInit) => {
          seen.push(new Request(url, init).headers.get("x-sigma-if-updated"))

          if (!status) throw new TypeError("Offline")

          return new Response(null, { status })
        },
        { preconnect() {} },
      ),
    })

    const error = await api.project
      .update(
        { projectID: target.projectID, myTodo: { project_id: 1, project_name: "B", work_package_id: 2 } },
        { headers: saving.headers },
      )
      .catch((error) => error)

    expect(seen).toEqual(["7"])
    const next = transition(saving, { type: "failed", error })

    if (status === 412) {
      expect(next).toEqual({ type: "changed" })
      expect(transition(next, choose)).toBe(next)
      continue
    }

    expect(next).toEqual({
      type: "ready",
      error: status === 403 ? "myTodo.denied" : status ? "myTodo.saveFailed" : "myTodo.offline",
    })
  }

  const closed = transition(saving, { type: "close" })
  expect(transition(closed, { type: "failed", error: new Error() })).toBe(closed)
})

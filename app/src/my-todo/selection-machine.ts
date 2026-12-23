import { ClientError, isForbiddenError, isUnauthorizedError } from "@opencode/client/promise"
import type { ServerConnection } from "@/runtime/server/registry"
import type { Project } from "@/runtime/server/types"

// Both the project store and the SDK can change underneath an open picker.
// The transport replaces its HTTP snapshot when the endpoint or credentials change.
export function selection(endpoint: ServerConnection.HttpBase, project: Pick<Project, "id" | "time">) {
  return { endpoint, projectID: project.id, revision: project.time?.updated }
}

type Target = ReturnType<typeof selection>

export type State =
  | { type: "ready"; error?: "myTodo.saveFailed" | "myTodo.denied" | "myTodo.offline" }
  | { type: "saving"; headers: Record<string, string> }
  | { type: "changed" }
  | { type: "closed" }

type Event =
  | { type: "choose"; target: Target; current?: Target }
  | { type: "failed"; error: unknown }
  | { type: "close" }

export function transition(state: State, event: Event): State {
  if (state.type === "closed") return state

  if (event.type === "close") return { type: "closed" }

  if (state.type === "ready" && event.type === "choose") {
    const target = event.target

    if (
      !Number.isSafeInteger(target.revision) ||
      target.endpoint !== event.current?.endpoint ||
      target.projectID !== event.current.projectID ||
      target.revision !== event.current.revision
    )
      return { type: "changed" }

    return { type: "saving", headers: { "x-sigma-if-updated": String(target.revision) } }
  }

  if (state.type === "saving" && event.type === "failed") {
    const error = event.error

    if (isUnauthorizedError(error) || isForbiddenError(error)) return { type: "ready", error: "myTodo.denied" }

    if (error instanceof ClientError) {
      if (error.reason === "Transport") return { type: "ready", error: "myTodo.offline" }

      if (error.reason === "UnexpectedStatus") {
        // SAFETY: the generated client records undeclared HTTP statuses in the cause.
        const cause = error.cause as { status: number }

        if (cause.status === 412) return { type: "changed" }

        if (cause.status === 403) return { type: "ready", error: "myTodo.denied" }
      }
    }

    return { type: "ready", error: "myTodo.saveFailed" }
  }

  return state
}

export function view(state: State) {
  if (state.type === "ready") return { busy: false, notice: state.error }

  return { busy: true, notice: state.type === "changed" ? ("myTodo.changed" as const) : undefined }
}

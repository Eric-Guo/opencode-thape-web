import type { MyTodo } from "@opencode/schema/my-todo"
import { Button } from "@opencode/ui/button"
import { useDialog } from "@opencode/ui/context/dialog"
import { useLanguage } from "@/runtime/i18n/language"
import type { ServerCtx } from "@/runtime/server/runtime"
import { createMemo, createResource, createSignal, onCleanup, Show } from "solid-js"
import type { Project } from "@/runtime/server/types"
import { selection, transition, view, type State } from "./selection-machine"
import { SelectProjectDialog } from "./select-project-dialog"

export function ProjectSelector(props: { server?: ServerCtx; project?: Project; sidebar?: boolean }) {
  const language = useLanguage()
  const dialog = useDialog()
  const selected = () => props.project?.myTodo

  const open = () => {
    const server = props.server

    if (!server || !props.project?.id) return
    const target = selection(server.sdk.http, props.project)

    dialog.show(() => {
      const picker = useDialog()
      const [state, setState] = createSignal<State>({ type: "ready" })
      const status = createMemo(() => view(state()))
      onCleanup(() => setState(transition(state(), { type: "close" })))

      const [catalog] = createResource(() => server.sdk.api.server.myTodoProjects())
      const projects = () => (catalog.state === "ready" ? catalog.latest : [])

      const notice = createMemo(() => {
        const key = status().notice

        if (key) return language.t(key)

        if (catalog.state === "errored") return language.t("myTodo.loadFailed")

        if (catalog.loading) return language.t("common.loading")

        if (!projects().length) return language.t("myTodo.empty")
      })

      const refresh = async () => {
        if (server.sdk.http !== target.endpoint) return
        server.data.project.invalidate()
        await server.data.project.sync()
        const fresh = server.data.project.get(target.projectID)

        if (!fresh || server.sdk.http !== target.endpoint) return
        const visible = server.projects.list().find((item) => item.id === target.projectID)

        if (visible && visible.time?.updated > fresh.time.updated) return
        server.sync.project.update(fresh)
      }

      const select = async (project: MyTodo.Project) => {
        if (status().busy || picker.closing) return
        const current = props.server && props.project && selection(props.server.sdk.http, props.project)
        const next = setState(transition(state(), { type: "choose", target, current }))

        if (next.type !== "saving") return refresh().catch(() => undefined)

        const saved = await server.sdk.api.project
          .update({ projectID: target.projectID, myTodo: project }, { headers: next.headers })
          .catch((error) => {
            const failed = setState(transition(state(), { type: "failed", error }))

            if (failed.type === "changed") void refresh().catch(() => undefined)
          })

        if (!saved) return
        await refresh().catch(() => undefined)

        if (state() === next) picker.close()
      }

      return (
        <SelectProjectDialog
          projects={projects()}
          value={selected()?.work_package_id}
          busy={status().busy}
          onSelect={select}
        >
          <Show when={notice()}>
            {(message) => (
              <p class="px-3 py-2 text-[13px] leading-5 text-v2-text-text-muted" role="status">
                {message()}
              </p>
            )}
          </Show>
        </SelectProjectDialog>
      )
    })
  }

  return (
    <Show when={props.server && props.project?.id}>
      <Button
        variant="ghost"
        onClick={open}
        class="h-7 min-w-0 max-w-48 shrink [app-region:no-drag]"
        classList={{ "mb-4 self-start": props.sidebar }}
        title={selected()?.project_name}
        aria-label={language.t("myTodo.selectProject")}
      >
        <span class="min-w-0 truncate">{selected()?.project_name ?? language.t("myTodo.selectProject")}</span>
      </Button>
    </Show>
  )
}

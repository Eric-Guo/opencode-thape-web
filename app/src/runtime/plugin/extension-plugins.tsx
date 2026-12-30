import type { PluginInfo } from "@opencode/client"
import { Predicate } from "effect"
import { createMemo, createSignal, createUniqueId, For, Show } from "solid-js"
import { Badge } from "@opencode/ui/badge"
import { Button } from "@opencode/ui/button"
import { Icon } from "@opencode/ui/icon"
import { pluginLabel } from "@/providers/catalog/plugin"
import { useLanguage } from "@/runtime/i18n/language"
import { usePlatform } from "@/runtime/platform/platform"
import { SettingsList } from "@/settings/list"
import { showToast } from "@/shell/notifications/toast"
import type { PluginUpdateView } from "@/settings/providers/plugin-update-machine"
import "@/settings/settings.css"
import { usePluginHost } from "./host"

/** Update controls for the listed plugins' packages; without them the rows offer no update. */
export type ExtensionPluginUpdates = {
  readonly view: (source: Extract<PluginInfo["source"], { type: "package" }>) => PluginUpdateView
  readonly update: (target: string) => void
}

/** Server packages can be updated here. Only bundled entries run in the desktop hosts. */
export function ExtensionPlugins(props: {
  plugins: readonly PluginInfo[]
  own: boolean
  updates?: ExtensionPluginUpdates
}) {
  const listed = createMemo(() => props.plugins.filter((plugin) => plugin.source.type !== "builtin"))

  return (
    <SettingsList variant="catalog">
      <For each={listed()}>
        {(plugin) => (
          <div class="settings-extension-row">
            <div class="settings-extension-lead">
              <Icon name="cube" class="text-v2-icon-icon-muted shrink-0" />
              <bdi dir="ltr" class="settings-extension-name truncate">
                {pluginLabel(plugin)}
              </bdi>
            </div>
            <PluginUpdateButton plugin={plugin} updates={props.updates} />
          </div>
        )}
      </For>
      <Show when={props.own}>
        <BundledFailures />
      </Show>
    </SettingsList>
  )
}

function BundledFailures() {
  const language = useLanguage()
  const host = usePluginHost()
  const bridge = usePlatform().plugins
  const error = (id: string) => host.failure(id)?.error ?? host.installed().find((item) => item.id === id)?.error
  const failed = createMemo(() => host.definitions().filter((entry) => error(entry.id) !== undefined))

  const reload = (id: string) => {
    host.reload(id)
    void bridge?.manager.reload(id).catch((cause: unknown) =>
      showToast({
        variant: "error",
        title:
          Predicate.hasProperty(cause, "code") && cause.code === "notFound"
            ? language.t("settings.plugins.error.notFound")
            : language.t("common.requestFailed"),
      }),
    )
  }

  return (
    <For each={failed()}>
      {(entry) => (
        <div class="settings-extension-row">
          <div class="settings-extension-lead">
            <Icon name="cube" class="text-v2-icon-icon-muted shrink-0" />
            <div class="flex min-w-0 flex-col gap-0.5">
              <div class="settings-provider-main">
                <bdi dir="ltr" class="settings-extension-name truncate">
                  {entry.id}
                </bdi>
                <Badge>{language.t("settings.plugins.builtin")}</Badge>
                <span class="text-11-regular text-v2-text-text-muted">
                  {language.t("settings.plugins.status.failed")}
                </span>
              </div>
              <Show when={error(entry.id)}>{(message) => <PluginError error={message()} />}</Show>
            </div>
          </div>
          <Button size="small" variant="ghost" onClick={() => reload(entry.id)}>
            {language.t("settings.plugins.reload")}
          </Button>
        </div>
      )}
    </For>
  )
}

/** Update for a package plugin with a newer version, or the update in progress; nothing otherwise. */
function PluginUpdateButton(props: { plugin: PluginInfo; updates?: ExtensionPluginUpdates }) {
  const language = useLanguage()

  const view = createMemo(() => {
    const source = props.plugin.source

    if (source.type !== "package" || !props.updates) return undefined

    const current = props.updates.view(source)

    return current.outdated || current.updating ? { ...current, target: source.target } : undefined
  })

  return (
    <Show when={view()}>
      {(current) => (
        <Button
          size="small"
          variant="ghost"
          class="shrink-0 whitespace-nowrap"
          disabled={current().updating}
          aria-busy={current().updating}
          aria-label={language.t("settings.plugins.update.label", { name: pluginLabel(props.plugin) })}
          onClick={() => props.updates?.update(current().target)}
        >
          {language.t(current().updating ? "settings.plugins.updating" : "settings.plugins.update")}
        </Button>
      )}
    </Show>
  )
}

/** A plugin's error: its first line, the message, with the rest (such as a stack trace) behind a toggle. */
function PluginError(props: { error: string }) {
  const language = useLanguage()
  const id = createUniqueId()
  const [open, setOpen] = createSignal(false)
  const message = () => props.error.split("\n", 1)[0]
  const more = () => props.error.trimEnd().includes("\n")

  return (
    <div class="flex min-w-0 flex-col items-start gap-1">
      <pre id={id} class="settings-server-dialog-error whitespace-pre-wrap">
        {open() || !more() ? props.error : message()}
      </pre>
      <Show when={more()}>
        <Button
          size="small"
          variant="ghost-muted"
          class="settings-plugin-error-toggle"
          aria-expanded={open()}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
        >
          {language.t(open() ? "settings.plugins.error.hide" : "settings.plugins.error.show")}
        </Button>
      </Show>
    </div>
  )
}

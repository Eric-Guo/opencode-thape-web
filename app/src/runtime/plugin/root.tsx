import { createContext, useContext, lazy, onCleanup, Show, Suspense, type ParentProps } from "solid-js"
import { runsOn, type Entry } from "@opencode/plugin/gui/host"
import { builtins } from "./builtins"
import { createMenubarItems, MenubarItemsProvider } from "./menubar-items"
import { usePlatform } from "@/runtime/platform/platform"
import { PluginHostProvider, usePluginHost } from "./host"
import { createIpcClients } from "./ipc"
import { createPluginAttachment, createHostApis, PluginAttachmentProvider, type HostApis } from "./host-apis"
import { PluginCommands } from "./commands"
import { PluginStyles, PluginThemes } from "./render"
import { PluginServersProvider } from "./servers"
import { PluginServerEndpoints } from "./server-shell"

const HostApisContext = createContext<HostApis>()

const PluginHotReload = import.meta.env.DEV ? lazy(() => import("./hmr")) : undefined

export function useHostApis() {
  const value = useContext(HostApisContext)

  if (!value) throw new Error("Host APIs are unavailable")

  return value
}

/** Mounts the plugin host for the window. Lives above the app interface so plugins can contribute servers. */
export function PluginRoot(props: ParentProps<{ plugins?: readonly Entry[] }>) {
  const platform = usePlatform()
  const apis = createHostApis()
  const bridge = platform.plugins
  const menubar = createMenubarItems(bridge)
  const ipcs = createIpcClients(bridge)
  onCleanup(ipcs.dispose)

  const os = platform.platform === "desktop" ? platform.os : undefined

  // Distribution plugins are fixed for this window, so read this prop once with the built-ins.
  const localBuiltins = [...builtins, ...(props.plugins ?? [])].filter((definition) => runsOn(definition, os))

  const builtinIds = new Set(localBuiltins.map((builtin) => builtin.id))

  return (
    <HostApisContext.Provider value={apis}>
      <PluginHostProvider
        definitions={() => localBuiltins}
        bridge={bridge}
        builtins={builtinIds}
        servers
        apis={apis.apis}
        whenMounted={apis.whenMounted}
        ipc={bridge ? (token) => ipcs.client(token) : undefined}
        generation={ipcs.generation}
        ipcFailed={ipcs.failed}
      >
        <PluginStyles />
        <PluginThemes />
        {PluginHotReload && (
          <Suspense>
            <PluginHotReload />
          </Suspense>
        )}
        <MenubarItemsProvider value={menubar}>
          <PluginServersProvider>{props.children}</PluginServersProvider>
        </MenubarItemsProvider>
      </PluginHostProvider>
    </HostApisContext.Provider>
  )
}

/** Attaches the session and layout HostApis and publishes plugin commands. Renders once plugins are active. */
export function PluginAttachment(props: ParentProps) {
  const host = usePluginHost()
  const attachment = createPluginAttachment(useHostApis())

  return (
    <PluginAttachmentProvider value={attachment}>
      <PluginCommands />
      <PluginServerEndpoints />
      <Show when={host.ready()}>
        <MountedInterface attach={attachment.attach} />
        {props.children}
      </Show>
    </PluginAttachmentProvider>
  )
}

/**
 * The app interface as the HostApis see it, mounted as the routes first render and not before: writes and dialogs made
 * while plugins set up wait until then.
 */
function MountedInterface(props: { attach: () => () => void }) {
  onCleanup(props.attach())

  return null
}

/** @file Navigate detected project roots independently of inventory card paging. */
import { el } from './element.js'
import { paginate } from './pagination.js'
import { compact } from './hotspots.js'

type Branch = {
  name: string
  children: Map<string, Branch>
  count: number
  project?: string
}

/**
 * Index a repository-relative path without interpreting values as filesystem commands.
 * @param paths - Filtered project roots with a dot representing the repository.
 * @returns The repository and its shared ancestor folders.
 */
function branches(paths: readonly string[]) {
  const root: Branch = { name: '', children: new Map(), count: paths.length }
  for (const path of paths) {
    let current = root
    if (path !== '.')
      for (const name of path.split('/')) {
        const child: Branch = current.children.get(name) ?? {
          name,
          children: new Map(),
          count: 0,
        }
        child.count++
        current.children.set(name, child)
        current = child
      }
    current.project = path
  }
  return root
}

/**
 * Render the repository hierarchy with lazy subtrees and a bounded number of siblings.
 * @param host - Dedicated tree container.
 * @param paths - Matched project paths from the full inventory.
 * @param select - Filter the inventory to one exact project, or all matches.
 */
export function projectTree(
  host: HTMLElement,
  paths: readonly string[],
  select: (path?: string) => void,
) {
  host.replaceChildren()
  host.hidden = !paths.length
  if (!paths.length) return
  const root = branches(paths)
  el(host, 'b', 'Repository structure')
  const home = el(
    host,
    'button',
    'Repository root · All projects (' + paths.length.toLocaleString() + ')',
    'tree-home',
  )
  home.setAttribute('aria-pressed', 'true')
  let active = home
  /**
   * Show the project details and update the selection marker.
   * @param button - The new current tree node.
   * @param path - Original manifest root or undefined for all projects.
   */
  function choose(button: HTMLButtonElement, path?: string) {
    active.setAttribute('aria-pressed', 'false')
    active = button
    active.setAttribute('aria-pressed', 'true')
    select(path)
  }
  home.onclick = () => {
    choose(home)
  }
  /**
   * Add a selectable project with the full path exposed to assistive technology.
   * @param parent - Tree branch.
   * @param path - Unmodified project key.
   * @param name - Compact leaf label.
   */
  function leaf(parent: HTMLElement, path: string, name: string) {
    const button = el(parent, 'button', compact(name), 'tree-project')
    button.title = path
    button.setAttribute(
      'aria-label',
      'Inspect project ' + (path === '.' ? 'Repository root' : path),
    )
    button.setAttribute('aria-pressed', 'false')
    button.onclick = () => {
      choose(button, path)
    }
  }
  /**
   * Page siblings independently and reveal nested branches only on demand.
   * @param parent - Current folder region.
   * @param branch - Directory whose children are shown.
   */
  function children(parent: HTMLElement, branch: Branch) {
    const controls = el(parent, 'div')
    if (branch === root && root.project)
      leaf(el(el(parent, 'ul'), 'li'), root.project, 'Root project (.)')
    const group = el(parent, 'ul')
    paginate(
      controls,
      [...branch.children.values()],
      'project branches',
      { size: 12 },
      (items) => {
        group.replaceChildren()
        for (let node of items) {
          const item = el(group, 'li')
          let name = node.name
          while (!node.project && node.children.size === 1) {
            for (const child of node.children.values()) {
              node = child
              name += '/' + node.name
              break
            }
          }
          if (!node.children.size && node.project) {
            leaf(item, node.project, name)
            continue
          }
          const folder = el(item, 'details')
          const title = el(folder, 'summary')
          title.title = name
          el(title, 'span', compact(name))
          el(title, 'small', node.count.toLocaleString())
          const sub = el(folder, 'div')
          folder.ontoggle = () => {
            if (!folder.open || sub.childElementCount) return
            if (node.project) leaf(sub, node.project, 'This project')
            children(sub, node)
          }
          folder.open = paths.length <= 12
        }
      },
    )
  }
  children(host, root)
}

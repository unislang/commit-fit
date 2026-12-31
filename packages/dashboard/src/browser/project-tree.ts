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

/** Shared state for one rendered tree. */
type Tree = {
  root: Branch
  expanded: boolean
  choose: (button: HTMLButtonElement, path?: string) => void
}

/**
 * Enter a named folder, creating it on first use and counting the visit.
 * @param current - Folder being descended from.
 * @param name - Path segment.
 * @returns The child folder.
 */
function descend(current: Branch, name: string) {
  const child: Branch = current.children.get(name) ?? {
    name,
    children: new Map(),
    count: 0,
  }
  child.count++
  current.children.set(name, child)
  return child
}

/**
 * Index a repository-relative path without interpreting values as filesystem commands.
 * @param paths - Filtered project roots with a dot representing the repository.
 * @returns The repository and its shared ancestor folders.
 */
function branches(paths: readonly string[]) {
  const root: Branch = { name: '', children: new Map(), count: paths.length }
  for (const path of paths) {
    const names = path === '.' ? [] : path.split('/')
    names.reduce(descend, root).project = path
  }
  return root
}

/**
 * Find the single subfolder of a folder that is not itself a project.
 * @param node - Folder to inspect.
 * @returns The only child, or nothing when the folder must stay visible.
 */
function onlyChild(node: Branch) {
  if (node.project || node.children.size !== 1) return undefined
  return [...node.children.values()][0]
}

/**
 * Merge chains of single-child folders into one labeled entry.
 * @param branch - First folder of a possible chain.
 * @returns The last folder in the chain and the joined label.
 */
function collapse(branch: Branch) {
  let node = branch
  let name = branch.name
  let next = onlyChild(node)
  while (next) {
    node = next
    name += '/' + next.name
    next = onlyChild(node)
  }
  return { node, name }
}

/**
 * Add a selectable project with the full path exposed to assistive technology.
 * @param tree - Shared tree state.
 * @param parent - Tree branch.
 * @param path - Unmodified project key.
 * @param name - Compact leaf label.
 */
function leaf(tree: Tree, parent: HTMLElement, path: string, name: string) {
  const button = el(parent, 'button', compact(name), 'tree-project')
  button.title = path
  button.setAttribute(
    'aria-label',
    'Inspect project ' + (path === '.' ? 'Repository root' : path),
  )
  button.setAttribute('aria-pressed', 'false')
  button.onclick = () => {
    tree.choose(button, path)
  }
}

/**
 * Fill a folder the first time it opens.
 * @param tree - Shared tree state.
 * @param sub - Region for the folder's content.
 * @param node - Folder being opened.
 */
function reveal(tree: Tree, sub: HTMLElement, node: Branch) {
  if (node.project) leaf(tree, sub, node.project, 'This project')
  children(tree, sub, node)
}

/**
 * Add a folder whose subtree is rendered only on demand.
 * @param tree - Shared tree state.
 * @param item - List item for the folder.
 * @param node - Folder to disclose.
 * @param name - Folder label, including collapsed ancestors.
 */
function folder(tree: Tree, item: HTMLElement, node: Branch, name: string) {
  const details = el(item, 'details')
  const title = el(details, 'summary')
  title.title = name
  el(title, 'span', compact(name))
  el(title, 'small', node.count.toLocaleString())
  const sub = el(details, 'div')
  details.ontoggle = () => {
    if (!details.open || sub.childElementCount) return
    reveal(tree, sub, node)
  }
  details.open = tree.expanded
}

/**
 * Add one sibling as a project or as a folder.
 * @param tree - Shared tree state.
 * @param group - Sibling list.
 * @param branch - Child of the displayed folder.
 */
function entry(tree: Tree, group: HTMLElement, branch: Branch) {
  const item = el(group, 'li')
  const { node, name } = collapse(branch)
  if (!node.children.size && node.project) leaf(tree, item, node.project, name)
  else folder(tree, item, node, name)
}

/**
 * Page siblings independently and reveal nested branches only on demand.
 * @param tree - Shared tree state.
 * @param parent - Current folder region.
 * @param branch - Directory whose children are shown.
 */
function children(tree: Tree, parent: HTMLElement, branch: Branch) {
  const controls = el(parent, 'div')
  if (branch === tree.root && branch.project)
    leaf(tree, el(el(parent, 'ul'), 'li'), branch.project, 'Root project (.)')
  const group = el(parent, 'ul')
  const siblings = [...branch.children.values()]
  paginate(controls, siblings, 'project branches', { size: 12 }, (items) => {
    group.replaceChildren()
    for (const node of items) entry(tree, group, node)
  })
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
  children({ root, expanded: paths.length <= 12, choose }, host, root)
}

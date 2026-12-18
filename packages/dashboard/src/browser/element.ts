/** @file Construct text-only dashboard elements and validate the report template. */

/**
 * Append a typed element without interpreting report text as markup.
 * @param parent - Parent node.
 * @param tag - HTML tag name.
 * @param text - Optional display text.
 * @param cls - Optional CSS classes.
 * @returns Appended HTML element.
 */
export const el = <T extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: T,
  text?: string | number,
  cls?: string,
) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = String(text)
  parent.append(e)
  return e
}

/**
 * Locate a required HTML node.
 * @param selector - CSS selector.
 * @returns Matching element.
 * @throws If the selector is invalid or the element is absent.
 */
export function requiredElement(selector: string) {
  const node = document.querySelector(selector)
  if (!(node instanceof HTMLElement)) throw Error('Missing element ' + selector)
  return node
}
/**
 * Remove all children from a required region.
 * @param selector - Region selector.
 * @returns Emptied region.
 * @throws If the region is missing.
 */
export const clear = (selector: string) => {
  const n = requiredElement(selector)
  n.replaceChildren()
  return n
}
/**
 * Check the types of all repository filter controls.
 * @returns Typed search, type, status, tag and dimension inputs.
 * @throws If the report template has missing or incompatible controls.
 */
export function controls() {
  const search = requiredElement('#filters input')
  const type = requiredElement('#filters select')
  const status = requiredElement('#status')
  const tag = requiredElement('#tag')
  const dim = requiredElement('#dimension')
  if (!(
    search instanceof HTMLInputElement &&
    type instanceof HTMLSelectElement &&
    status instanceof HTMLSelectElement &&
    tag instanceof HTMLSelectElement &&
    dim instanceof HTMLSelectElement
  ))
    throw Error('Invalid controls')
  return { search, type, status, tag, dim }
}

/**
 * Require an actionable button in the template.
 * @param id - Button selector.
 * @returns Matching button.
 * @throws If the element is missing or has a different type.
 */
export function button(id: string) {
  const control = requiredElement(id)
  if (!(control instanceof HTMLButtonElement))
    throw Error('Expected button ' + id)
  return control
}
/**
 * Require a native input in the template.
 * @param id - Input selector.
 * @returns Matching input.
 * @throws If the element is missing or has a different type.
 */
export function input(id: string) {
  const control = requiredElement(id)
  if (!(control instanceof HTMLInputElement))
    throw Error('Expected input ' + id)
  return control
}

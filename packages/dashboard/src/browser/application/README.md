# Dashboard interactions

## Purpose

Keep routes and the current history selection consistent across dashboard features.

## Structure

`routing.ts` owns URL fragments, headings and persona controls. `selection.ts` owns cancellable searches, dimensions and drill-down.

## Expectations

Capture control values before filtering. Invalidate pending analytics on input and only publish a complete selection.

## Example

A role change preserves the search. Leaving the change log clears the targeted revision.

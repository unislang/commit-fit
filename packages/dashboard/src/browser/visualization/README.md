# Overview charts

## Purpose

Keep chart bindings independent of application routing.

## Structure

`overview.ts` manages chart lifetimes, equivalent tables, contributor history and the displayed dimensions.

## Expectations

Reuse chart instances, window large series, expose numbers without color and keep matching chart and table slices.

## Example

A bar click calls the application filter callback with its dimension and label.

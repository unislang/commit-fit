# Shared dashboard state

## Purpose

Define reusable presentation state independent of browser controls.

## Structure

`commit-window.ts` calculates half-open intervals, insertion direction and page eviction.

## Expectations

Never mutate the previous state. Retain at most one adjacent page and reject invalid navigation.

## Example

A request for offset 50 after viewing the first 50 commits retains rows 0 through 99 when available.

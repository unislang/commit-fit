# Standalone dashboard

## Purpose

Build a self-contained repository or portfolio report that can open from a local file.

## Structure

- [Package manifest](package.json) defines dependencies and build targets.
- [scripts/](scripts/README.md) Combine compiled browser code, styles and the HTML template into the report asset.
- [src/](src/README.md) Serialize validated report data into the built browser template.

## Expectations

Render recorded observations without contacting a repository or model. Keep keyboard controls and table alternatives aligned with graphical selections.

## Example

Run `pnpm demo` from the root, open `examples/demo.html` and use `pnpm test:playwright` to exercise the generated report.

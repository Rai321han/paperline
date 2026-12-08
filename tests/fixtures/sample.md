# Reading with Paperline

A quiet, focused space for local Markdown documents. Paperline renders **strong emphasis**, *subtle emphasis*, `inline code`, and [safe external links](https://example.com).

> Good typography is invisible until it is missing.

## Contents that matter

### Code

```rust
fn main() {
    println!("Hello from a local file");
}
```

```javascript
const sections = ["read", "search", "remember"];
console.log(sections.join(" → "));
```

### Tables

| Feature | Status | Notes |
| --- | --- | --- |
| Offline reading | Ready | No network required |
| Search | Ready | Ignores diagrams and math |
| Themes | Ready | Light, dark, and system |

### Tasks

- [x] Open a local document
- [x] Keep the interface quiet
- [ ] Write something worth reading

## Diagrams

```mermaid
flowchart LR
  File[Local Markdown] --> Render[Render]
  Render --> Read[Read]
  Render --> Search[Search]
```

## Mathematics

Inline math like $e^{i\pi} + 1 = 0$ and a display equation:

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

## A local image

![Paperline mark](diagram.svg)

## Footnotes

A footnote can hold a small aside.[^quiet]

[^quiet]: Paperline never sends document contents anywhere.

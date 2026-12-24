<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Repository instructions and documentation

Follow the root [AGENTS.md](../../AGENTS.md), including selective documentation
maintenance. Read only the context/guides relevant to the task; index new durable
feature docs in [README](../../README.md#feature-and-reference-documents).

Use the tan operational desk styling for current employee-facing work. Keep
order line items and activity lazy, preserve URL search/return context, and
distinguish saved-data reloads from Printavo requests. Business defaults belong
in the existing [configuration directory](config), rather than duplicated UI
constants. Inspect the central [feature catalog](lib/features/feature-flags.ts)
and relevant database permissions before changing access behavior.

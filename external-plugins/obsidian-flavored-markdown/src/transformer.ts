import type {
  Root,
  Html,
  BlockContent,
  PhrasingContent,
  DefinitionContent,
  Paragraph,
  Code,
  Parent,
  Literal,
  Image,
  Link,
} from "mdast";
import type { Node } from "unist";
import type { Element, Root as HtmlRoot } from "hast";
import type { PluggableList } from "unified";
import type { QuartzTransformerPlugin, JSResource, CSSResource } from "@quartz-community/types";
import path from "path";
import remarkObsidian from "@quartz-community/remark-obsidian";
import rehypeObsidian from "@quartz-community/rehype-obsidian";
import rehypeRaw from "rehype-raw";
import { SKIP, visit } from "unist-util-visit";
import {
  pathToRoot,
  slugTag,
  slugifyFilePath,
  capitalize,
  escapeHTML,
} from "@quartz-community/utils";
import type { FilePath, FullSlug } from "@quartz-community/utils";
// @ts-expect-error -- inline script import
import calloutScript from "./scripts/callout.inline";
// @ts-expect-error -- inline script import
import checkboxScript from "./scripts/checkbox.inline";
// @ts-expect-error -- inline script import
import mermaidScript from "./scripts/mermaid.inline";
import mermaidStyle from "./styles/mermaid.inline.scss";
import { toHast } from "mdast-util-to-hast";
import { toHtml } from "hast-util-to-html";

export interface ObsidianFlavoredMarkdownOptions {
  comments: boolean;
  highlight: boolean;
  wikilinks: boolean;
  callouts: boolean;
  mermaid: boolean;
  parseTags: boolean;
  parseBlockReferences: boolean;
  enableInHtmlEmbed: boolean;
  enableYouTubeEmbed: boolean;
  enableTweetEmbed: boolean;
  enableVideoEmbed: boolean;
  enableCheckbox: boolean;
  enableObsidianUri: boolean;
  disableBrokenWikilinks: boolean;
}

const defaultOptions: ObsidianFlavoredMarkdownOptions = {
  comments: true,
  highlight: true,
  wikilinks: true,
  callouts: true,
  mermaid: true,
  parseTags: true,
  parseBlockReferences: true,
  enableInHtmlEmbed: false,
  enableYouTubeEmbed: true,
  enableTweetEmbed: true,
  enableVideoEmbed: true,
  enableCheckbox: false,
  enableObsidianUri: true,
  disableBrokenWikilinks: false,
};

const calloutMapping = {
  note: "note",
  abstract: "abstract",
  summary: "abstract",
  tldr: "abstract",
  info: "info",
  todo: "todo",
  tip: "tip",
  hint: "tip",
  important: "tip",
  success: "success",
  check: "success",
  done: "success",
  question: "question",
  help: "question",
  faq: "question",
  warning: "warning",
  attention: "warning",
  caution: "warning",
  failure: "failure",
  missing: "failure",
  fail: "failure",
  danger: "danger",
  error: "danger",
  bug: "bug",
  example: "example",
  quote: "quote",
  cite: "quote",
} as const;

function canonicalizeCallout(calloutName: string): keyof typeof calloutMapping {
  const normalizedCallout = calloutName.toLowerCase();
  // if callout is not recognized, make it a custom one
  return Object.hasOwn(calloutMapping, normalizedCallout)
    ? calloutMapping[normalizedCallout as keyof typeof calloutMapping]
    : (calloutName as keyof typeof calloutMapping);
}

const DANGEROUS_URL_SCHEME_REGEX = /^[\u0000-\u0020]*(?:javascript|vbscript|data):/i;

export function isSafeUrl(url: string): boolean {
  return !DANGEROUS_URL_SCHEME_REGEX.test(url);
}

export const externalLinkRegex = /^https?:\/\//i;

// !?                 -> optional embedding
// \[\[               -> open brace
// ([^\[\]\|\#]+)     -> one or more non-special characters ([,],|, or #) (name)
// (#[^\[\]\|\#]+)?   -> # then one or more non-special characters (heading link)
// (\\?\|[^\[\]\#]+)? -> optional escape \ then | then zero or more non-special characters (alias)
// Deprecated: retained for backwards compatibility only; parsing now uses remark-obsidian.
export const wikilinkRegex = new RegExp(
  /!?\[\[([^\[\]#|\\]+)?(#+[^\[\]#|\\]+)?(\\?\|[^\[\]#]*)?\]\]/g,
);
// from https://github.com/escwxyz/remark-obsidian-callout/blob/main/src/index.ts
const calloutRegex = /^\[!([\w-]+)(?:\|([^\]]+))?\]([+-]?)/;
const calloutLineRegex = /^> *\[![\w-]+(?:\|[^\]]*)?\][+-]?.*$/gm;
// (?<=^| )             -> a lookbehind assertion, tag should start be separated by a space or be the start of the line
// #(...)               -> capturing group, tag itself must start with #
// (?:[-_\p{L}\d\p{Z}])+       -> non-capturing group, non-empty string of (Unicode-aware) alpha-numeric characters and symbols, hyphens and/or underscores
// (?:\/[-_\p{L}\d\p{Z}]+)*)   -> non-capturing group, matches an arbitrary number of tag strings separated by "/"
const videoExtensionRegex = /\.(mp4|webm|ogg|avi|mov|flv|wmv|mkv|mpg|mpeg|3gp|m4v)$/;
const pureImageSizeRegex = /^(\d+)(?:x(\d+))?$/;

export function parseWikilinkImageAlias(rawAlias: string): {
  alt: string;
  width: string;
  height: string;
} {
  const trimmed = rawAlias.trim();
  if (trimmed.length === 0) {
    return { alt: "", width: "auto", height: "auto" };
  }

  const pureMatch = pureImageSizeRegex.exec(trimmed);
  if (pureMatch) {
    return {
      alt: "",
      width: pureMatch[1] ?? "auto",
      height: pureMatch[2] ?? "auto",
    };
  }

  const pipeIdx = trimmed.lastIndexOf("|");
  if (pipeIdx !== -1) {
    const afterPipe = trimmed.slice(pipeIdx + 1).trim();
    const sizeMatch = pureImageSizeRegex.exec(afterPipe);
    if (sizeMatch) {
      return {
        alt: trimmed.slice(0, pipeIdx).trimEnd(),
        width: sizeMatch[1] ?? "auto",
        height: sizeMatch[2] ?? "auto",
      };
    }
  }

  let i = trimmed.length;
  while (i > 0 && !/\s/.test(trimmed[i - 1]!)) {
    i--;
  }
  if (i > 0) {
    const tail = trimmed.slice(i);
    const tailMatch = pureImageSizeRegex.exec(tail);
    if (tailMatch && tailMatch[2]) {
      return {
        alt: trimmed.slice(0, i).trimEnd(),
        width: tailMatch[1] ?? "auto",
        height: tailMatch[2],
      };
    }
  }

  return { alt: trimmed, width: "auto", height: "auto" };
}

type WikilinkNode = Node & {
  type: "wikilink";
  path?: string;
  heading?: string;
  alias?: string;
  embedded?: boolean;
};

type HighlightNode = Parent & {
  type: "highlight";
};

type TagNode = Literal & {
  type: "tag";
  value: string;
};

function isResolvableWikilink(fp: string, allSlugs: FullSlug[] | undefined): boolean {
  if (!allSlugs || allSlugs.length === 0) return false;

  const targetCanonical = slugifyFilePath(fp as FilePath);

  if (allSlugs.includes(targetCanonical as FullSlug)) {
    return true;
  }

  const targetFileName = targetCanonical.split("/").filter(Boolean).at(-1);
  if (!targetFileName) return false;

  const matchingFileNames = allSlugs.filter((slug) => slug.split("/").at(-1) === targetFileName);
  return matchingFileNames.length === 1;
}

const getLiteralValue = (child: Node): string => {
  const literalChild = child as { value?: unknown };
  if (typeof literalChild.value === "string") {
    return literalChild.value;
  }
  return "";
};

export const ObsidianFlavoredMarkdown: QuartzTransformerPlugin<
  Partial<ObsidianFlavoredMarkdownOptions>
> = (userOpts) => {
  const opts = { ...defaultOptions, ...userOpts };

  const mdastToHtml = (ast: PhrasingContent | Paragraph) => {
    const hast = toHast(ast, { allowDangerousHtml: true })!;
    return toHtml(hast, { allowDangerousHtml: true });
  };

  return {
    name: "ObsidianFlavoredMarkdown",
    textTransform(_ctx, src) {
      // pre-transform blockquotes
      if (opts.callouts) {
        src = src.replace(calloutLineRegex, (value) => {
          // force newline after title of callout
          return value + "\n> ";
        });
      }

      return src;
    },
    markdownPlugins(ctx) {
      const plugins: PluggableList = [];

      plugins.push([
        remarkObsidian,
        {
          wikilinks: opts.wikilinks,
          highlights: opts.highlight,
          comments: opts.comments,
          tags: opts.parseTags,
          customTaskChars: opts.enableCheckbox,
        },
      ]);

      plugins.push(() => {
        return (tree: Root, file) => {
          const base = pathToRoot(file.data.slug! as FullSlug);

          if (opts.wikilinks) {
            visit(
              tree,
              (node) => node.type === "wikilink",
              (node, index: number | undefined, parent: Parent | undefined) => {
                if (parent == null || index == null) return;
                const wikilinkNode = node as WikilinkNode;

                const fp = wikilinkNode.path?.trim() ?? "";
                const anchor = wikilinkNode.heading?.trim() ?? "";
                const aliasRaw = wikilinkNode.alias?.trim() ?? "";
                const alias = aliasRaw.length > 0 ? aliasRaw : undefined;

                let replacement: BlockContent | PhrasingContent | Html;

                if (wikilinkNode.embedded) {
                  const ext: string = path.extname(fp).toLowerCase();
                  const url = slugifyFilePath(fp as FilePath);
                  if (!isSafeUrl(fp) || !isSafeUrl(url)) {
                    replacement = {
                      type: "text",
                      value: alias ?? fp,
                    };
                  } else if ([".png", ".jpg", ".jpeg", ".gif", ".bmp", ".webp"].includes(ext)) {
                    const { alt, width, height } = parseWikilinkImageAlias(alias ?? "");
                    const imageNode: Image = {
                      type: "image",
                      url,
                      alt: "",
                      data: {
                        hProperties: {
                          width,
                          height,
                          alt,
                        },
                      },
                    };
                    replacement = imageNode;
                  } else if (ext === ".svg") {
                    const { alt, width, height } = parseWikilinkImageAlias(alias ?? "");
                    replacement = {
                      type: "emphasis",
                      data: {
                        hName: "object",
                        hProperties: {
                          data: url,
                          type: "image/svg+xml",
                          width,
                          height,
                          "aria-label": alt,
                        },
                        hChildren: [],
                      },
                      children: [],
                    };
                  } else if ([".mp4", ".webm", ".ogv", ".mov", ".mkv"].includes(ext)) {
                    replacement = {
                      type: "emphasis",
                      data: {
                        hName: "video",
                        hProperties: {
                          src: url,
                          controls: true,
                        },
                        hChildren: [],
                      },
                      children: [],
                    };
                  } else if (
                    [".mp3", ".webm", ".wav", ".m4a", ".ogg", ".3gp", ".flac"].includes(ext)
                  ) {
                    replacement = {
                      type: "emphasis",
                      data: {
                        hName: "audio",
                        hProperties: {
                          src: url,
                          controls: true,
                        },
                        hChildren: [],
                      },
                      children: [],
                    };
                  } else if ([".pdf"].includes(ext)) {
                    replacement = {
                      type: "emphasis",
                      data: {
                        hName: "iframe",
                        hProperties: {
                          src: url,
                          className: ["pdf"],
                        },
                        hChildren: [],
                      },
                      children: [],
                    };
                  } else {
                    // For page transclusions (e.g. ![[file.canvas]]), strip the file extension
                    // so the embed URL targets the virtual page slug (which has no extension)
                    // rather than the raw source file path.
                    const transcludeUrl = slugifyFilePath(fp as FilePath, true);
                    const block = anchor ? `#${anchor}` : "";
                    const escapedTranscludeUrl = escapeHTML(transcludeUrl);
                    const escapedBlock = escapeHTML(block);
                    const escapedAlias = escapeHTML(alias ?? "");
                    replacement = {
                      type: "html",
                      data: { hProperties: { transclude: true } },
                      value: `<blockquote class="transclude" data-url="${escapedTranscludeUrl}" data-block="${escapedBlock}" data-embed-alias="${escapedAlias}"><a href="${escapedTranscludeUrl}${escapedBlock}" class="transclude-inner">Transclude of ${escapedTranscludeUrl}${escapedBlock}</a></blockquote>`,
                    };
                  }
                } else if (!isSafeUrl(fp)) {
                  replacement = {
                    type: "text",
                    value: alias ?? fp,
                  };
                } else if (fp.match(externalLinkRegex)) {
                  const linkNode: Link = {
                    type: "link",
                    url: fp,
                    children: [{ type: "text", value: alias ?? fp }],
                  };
                  replacement = linkNode;
                } else if (opts.disableBrokenWikilinks) {
                  const exists = isResolvableWikilink(fp, ctx.allSlugs as FullSlug[] | undefined);
                  if (!exists) {
                    replacement = {
                      type: "emphasis",
                      data: {
                        hName: "a",
                        hProperties: {
                          className: ["internal", "broken"],
                        },
                      },
                      children: [{ type: "text", value: alias ?? fp }],
                    };
                  } else {
                    const anchorPart = anchor ? `#${anchor}` : "";
                    const linkNode: Link = {
                      type: "link",
                      url: fp + anchorPart,
                      children: [{ type: "text", value: alias ?? fp }],
                    };
                    replacement = linkNode;
                  }
                } else {
                  const anchorPart = anchor ? `#${anchor}` : "";
                  const linkNode: Link = {
                    type: "link",
                    url: fp + anchorPart,
                    children: [{ type: "text", value: alias ?? fp }],
                  };
                  replacement = linkNode;
                }

                parent.children[index] = replacement;
                return SKIP;
              },
            );
          }

          if (opts.highlight) {
            visit(
              tree,
              (node) => node.type === "highlight",
              (node, index: number | undefined, parent: Parent | undefined) => {
                if (parent == null || index == null) return;
                const highlightNode = node as HighlightNode;
                const text = highlightNode.children?.map(getLiteralValue).join("") ?? "";
                parent.children[index] = {
                  type: "emphasis",
                  data: {
                    hName: "span",
                    hProperties: {
                      className: ["text-highlight"],
                    },
                  },
                  children: [{ type: "text", value: text }],
                };
                return SKIP;
              },
            );
          }

          if (opts.parseTags) {
            visit(
              tree,
              (node) => node.type === "tag",
              (node, index: number | undefined, parent: Parent | undefined) => {
                if (parent == null || index == null) return;
                const tagNode = node as TagNode;
                if (/^[/\d]+$/.test(tagNode.value ?? "")) {
                  parent.children[index] = {
                    type: "text",
                    value: `#${tagNode.value ?? ""}`,
                  };
                  return SKIP;
                }

                const tag = slugTag(tagNode.value);
                if (file.data.frontmatter) {
                  const frontmatter = file.data.frontmatter as { tags?: string[] };
                  const noteTags = frontmatter.tags ?? [];
                  frontmatter.tags = [...new Set([...noteTags, tag])];
                }

                const tagLink: Link = {
                  type: "link",
                  url: base + `/tags/${tag}`,
                  data: {
                    hProperties: {
                      className: ["tag-link"],
                    },
                  },
                  children: [{ type: "text", value: tag }],
                };
                parent.children[index] = tagLink;
                return SKIP;
              },
            );
          }

          if (opts.enableInHtmlEmbed) {
            visit(tree, "html", (node: Html) => {
              if (opts.wikilinks) {
                node.value = node.value.replace(
                  wikilinkRegex,
                  (fullMatch, rawFp?: string, rawHeading?: string, rawAlias?: string) => {
                    const fp = rawFp?.trim() ?? "";
                    const anchor = rawHeading?.trim().replace(/^#+/, "") ?? "";
                    const isEmbed = fullMatch.startsWith("!");
                    let alias = rawAlias?.replace(/^\\\||\|/, "").trim() ?? "";
                    if (alias.length === 0) alias = fp;

                    if (isEmbed) {
                      return fullMatch;
                    }

                    const escapedAlias = escapeHTML(alias);
                    if (!isSafeUrl(fp)) {
                      return escapedAlias;
                    }

                    const anchorPart = anchor ? `#${anchor}` : "";
                    if (fp.match(externalLinkRegex)) {
                      return `<a href="${escapeHTML(fp)}">${escapedAlias}</a>`;
                    }
                    return `<a href="${escapeHTML(fp + anchorPart)}">${escapedAlias}</a>`;
                  },
                );
              }

              if (opts.highlight) {
                node.value = node.value.replace(
                  /==((?!=).+?)==/g,
                  (_match, text: string) => `<span class="text-highlight">${escapeHTML(text)}</span>`,
                );
              }

              if (opts.parseTags) {
                node.value = node.value.replace(
                  /(?<=^|\s)#((?:[-_\p{L}\d])+(?:\/[-_\p{L}\d]+)*)/gu,
                  (_match, tag: string) => {
                    if (/^[\d/]+$/.test(tag)) return `#${tag}`;
                    const slug = slugTag(tag);
                    return `<a href="${escapeHTML(base)}/tags/${escapeHTML(slug)}" class="tag-link">${escapeHTML(slug)}</a>`;
                  },
                );
              }
            });
          }
        };
      });

      if (opts.enableVideoEmbed) {
        plugins.push(() => {
          return (tree: Root, _file) => {
            visit(tree, "image", (node, index, parent) => {
              if (parent && index !== undefined && videoExtensionRegex.test(node.url)) {
                if (!isSafeUrl(node.url)) {
                  parent.children.splice(index, 1, {
                    type: "text",
                    value: node.alt ?? "",
                  });
                  return SKIP;
                }

                const newNode: PhrasingContent = {
                  type: "emphasis",
                  data: {
                    hName: "video",
                    hProperties: {
                      controls: true,
                      src: node.url,
                    },
                    hChildren: [],
                  },
                  children: [],
                };

                parent.children.splice(index, 1, newNode);
                return SKIP;
              }
            });
          };
        });
      }

      if (opts.callouts) {
        plugins.push(() => {
          return (tree: Root, _file) => {
            visit(tree, "blockquote", (node) => {
              if (node.children.length === 0) {
                return;
              }

              // find first line and callout content
              const [firstChild, ...calloutContent] = node.children;
              if (!firstChild || firstChild.type !== "paragraph") {
                return;
              }
              const firstText = firstChild.children[0];
              if (firstText?.type !== "text") {
                return;
              }

              const text = firstText.value;
              const restOfTitle = firstChild.children.slice(1);
              const [firstLine, ...remainingLines] = text.split("\n") as [string, ...string[]];
              const remainingText = remainingLines.join("\n");

              const match = firstLine.match(calloutRegex);
              if (match && match.input) {
                const [calloutDirective, typeString, calloutMetaData, collapseChar] = match;
                const typeStringValue = typeString ?? "";
                const calloutType = canonicalizeCallout(typeStringValue.toLowerCase());
                const collapse = collapseChar === "+" || collapseChar === "-";
                const defaultState = collapseChar === "-" ? "collapsed" : "expanded";
                const titleContent = match.input.slice(calloutDirective.length).trim();
                const useDefaultTitle = titleContent === "" && restOfTitle.length === 0;
                const titleNode: Paragraph = {
                  type: "paragraph",
                  children: [
                    {
                      type: "text",
                      value: useDefaultTitle
                        ? capitalize(typeStringValue).replace(/-/g, " ")
                        : titleContent + " ",
                    },
                    ...restOfTitle,
                  ],
                };
                const title = mdastToHtml(titleNode);

                const toggleIcon = `<div class="fold-callout-icon"></div>`;

                const titleHtml: Html = {
                  type: "html",
                  value: `<div
                  class="callout-title"
                >
                  <div class="callout-icon"></div>
                  <div class="callout-title-inner">${title}</div>
                  ${collapse ? toggleIcon : ""}
                </div>`,
                };

                const blockquoteContent: (BlockContent | DefinitionContent)[] = [titleHtml];
                if (remainingText.length > 0) {
                  blockquoteContent.push({
                    type: "paragraph",
                    children: [
                      {
                        type: "text",
                        value: remainingText,
                      },
                    ],
                  });
                }

                // For the rest of the MD callout elements other than the title, wrap them with
                // two nested HTML <div>s (use some hacked mdhast component to achieve this) of
                // class `callout-content` and `callout-content-inner` respectively for
                // grid-based collapsible animation.
                if (calloutContent.length > 0) {
                  node.children = [
                    node.children[0]!,
                    {
                      data: { hProperties: { className: ["callout-content"] }, hName: "div" },
                      type: "blockquote",
                      children: [...calloutContent],
                    },
                  ];
                }

                // replace first line of blockquote with title and rest of the paragraph text
                node.children.splice(0, 1, ...blockquoteContent);

                const classNames = ["callout", calloutType];
                if (collapse) {
                  classNames.push("is-collapsible");
                }
                if (defaultState === "collapsed") {
                  classNames.push("is-collapsed");
                }

                // add properties to base blockquote
                node.data = {
                  hProperties: {
                    ...(node.data?.hProperties ?? {}),
                    className: classNames,
                    "data-callout": calloutType,
                    "data-callout-fold": collapse,
                    "data-callout-metadata": calloutMetaData,
                  },
                };
              }
            });
          };
        });
      }

      if (opts.mermaid) {
        plugins.push(() => {
          return (tree: Root, file) => {
            visit(tree, "code", (node: Code) => {
              if (node.lang === "mermaid") {
                file.data.hasMermaidDiagram = true;
                node.data = {
                  hProperties: {
                    className: ["mermaid"],
                    "data-clipboard": JSON.stringify(node.value),
                  },
                };
              }
            });
          };
        });
      }

      return plugins;
    },
    htmlPlugins() {
      const plugins: PluggableList = [rehypeRaw];

      plugins.push([
        rehypeObsidian,
        {
          blockReferences: opts.parseBlockReferences,
          youTubeEmbed: opts.enableYouTubeEmbed,
          tweetEmbed: opts.enableTweetEmbed,
          checkbox: opts.enableCheckbox,
          mermaid: opts.mermaid,
          obsidianUri: opts.enableObsidianUri,
        },
      ]);

      return plugins;
    },
    externalResources() {
      const js: JSResource[] = [];
      const css: CSSResource[] = [];

      if (opts.enableCheckbox) {
        js.push({
          script: checkboxScript,
          loadTime: "afterDOMReady",
          contentType: "inline",
        });
      }

      if (opts.callouts) {
        js.push({
          script: calloutScript,
          loadTime: "afterDOMReady",
          contentType: "inline",
        });
      }

      if (opts.mermaid) {
        js.push({
          script: mermaidScript,
          loadTime: "afterDOMReady",
          contentType: "inline",
          moduleType: "module",
        });

        css.push({
          content: mermaidStyle,
          inline: true,
        });
      }

      return { js, css };
    },
  };
};

declare module "vfile" {
  interface DataMap {
    blocks: Record<string, Element>;
    htmlAst: HtmlRoot;
    hasMermaidDiagram: boolean | undefined;
  }
}

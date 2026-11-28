import { SITE } from "@/consts"
import { getCollection, type CollectionEntry } from "astro:content"
import { isSubpost } from "@/lib/utils"

const titleStrikethrough = /~~([^~\n]+)~~/g

export const titleText = (title: string) =>
  title.replace(titleStrikethrough, "$1")

export const titleEmbedText = (title: string) =>
  title.replace(titleStrikethrough, (_match, text: string) => {
    const struck = Array.from(text, (character) => `${character}\u0336`).join(
      "",
    )
    return `\u200a\u0336${struck}\u200a`
  })

export const titleHtml = (title: string) =>
  title
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replace(titleStrikethrough, "<del>$1</del>")

/** A post's title keeps one view-transition-name from list to article. */
export const titleTransition = (id: string) =>
  `view-transition-name: post-${id.replace(/[^a-z0-9-]/gi, "-")}; view-transition-class: post-title`

export const dateTransition = (id: string) =>
  `view-transition-name: date-${id.replace(/[^a-z0-9-]/gi, "-")}; view-transition-class: post-date`

export const pageTitle = (title: string) =>
  `${titleText(title)} | ${SITE.title}`

export async function getPosts(): Promise<CollectionEntry<"blog">[]> {
  const posts = await getCollection("blog", ({ data }) => !data.draft)
  return posts
    .filter((post) => !isSubpost(post.id))
    .sort((a, b) => b.data.date.getTime() - a.data.date.getTime())
}

export async function getSubposts(): Promise<
  Map<string, CollectionEntry<"blog">[]>
> {
  const posts = await getCollection(
    "blog",
    ({ id, data }) => !data.draft && id.split("/").length === 2,
  )
  posts.sort(
    (a, b) =>
      (a.data.order ?? Infinity) - (b.data.order ?? Infinity) ||
      a.data.date.getTime() - b.data.date.getTime(),
  )
  return Map.groupBy(posts, (post) => post.id.split("/")[0])
}

export async function getTags(): Promise<
  Map<string, CollectionEntry<"blog">[]>
> {
  const posts = await getPosts()
  const series = await getSubposts()
  const tags = new Map<string, CollectionEntry<"blog">[]>()
  for (const post of posts) {
    const chain = [post, ...(series.get(post.id) ?? [])]
    for (const tag of new Set(
      chain.flatMap((entry) => entry.data.tags ?? []),
    )) {
      const tagged = tags.get(tag)
      if (tagged) tagged.push(post)
      else tags.set(tag, [post])
    }
  }
  return new Map(
    [...tags].sort(
      ([a, postsA], [b, postsB]) =>
        postsB.length - postsA.length || a.localeCompare(b),
    ),
  )
}

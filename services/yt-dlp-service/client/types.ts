export type ExtractRequest = {
  url: string
  include_formats?: boolean
  include_subtitles?: boolean
}

export type ExtractFormat = {
  format_id: string | null
  ext: string | null
  vcodec: string | null
  acodec: string | null
  width: number | null
  height: number | null
  fps: number | null
  tbr: number | null
  filesize: number | null
  filesize_approx: number | null
}

export type ExtractJsonResponse = {
  id: string | null
  title: string | null
  webpage_url: string | null
  duration: number | null
  uploader: string | null
  channel: string | null
  upload_date: string | null
  description: string | null
  thumbnail: string | null
  tags: string[]
  categories: string[]
  view_count: number | null
  like_count: number | null
  live_status: string | null
  availability: string | null
  extractor: string | null
  extractor_key: string | null
  subtitle_languages?: string[]
  auto_caption_languages?: string[]
  formats?: ExtractFormat[]
}

export type ExtractError = {
  detail: string
}

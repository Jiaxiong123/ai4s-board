// 精选的门槛。评分标准本身写在 prompts/selection-score.md；这里只决定“多少分算入选”。
// 每篇资料由评分模型独立打两次分（0–100），两次之和 ≥ 2 × 门槛才成为精选候选。
// 默认门槛先保持原数值。换了评分标准之后，用标注样本再校准，不要凭感觉改这些数。

export const SELECTION = {
  /** T1 官方一手 · T1_5 官方账号 · T2 媒体与个人。没列出的分级不参与精选。 */
  thresholds: { T1: 60, T1_5: 65, T2: 76 } as Record<string, number>,
  /**
   * 信源类别只抬高门槛、不降低。综合科技媒体的日常稿里，科学工作只占一部分。
   * 70 沿用原示例类别的数值，不是重新校准的结果。
   */
  classes: {
    "general-media": { label: "综合科技媒体", threshold: 70 },
  } as Record<string, { label: string; threshold: number }>,
  /** 没入选、但平均分高于这个数的资料，也用精选的写法来写。 */
  understandFloor: 50,
  /** 浏览“全部动态”只出平均分不低于这个数的资料。搜索不受限。 */
  browseFloor: 40,
  /** 这些分类不受 browseFloor 限制：名单内公司的重大事件已由预筛把关，分数按科研价值打，普遍偏低。 */
  browseAlways: ["company-news"] as string[],
} as const;

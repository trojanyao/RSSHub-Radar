import _ from "lodash"

import MD5 from "md5.js"
import { getConfig } from "./config"
import { defaultRules } from "./radar-rules"
import type { Rules } from "./types"
import { getRadarRulesUrl } from "./utils"

export function parseRules(rules: string, forceJSON?: boolean) {
  let incomeRules = rules
  if (incomeRules) {
    if (typeof rules === "string") {
      try {
        incomeRules = JSON.parse(rules)
      } catch (error) {}
    }
  }
  return _.mergeWith({}, defaultRules, incomeRules, (objValue, srcValue) => {
    if (_.isFunction(srcValue)) {
      return srcValue
    } else if (_.isFunction(objValue)) {
      return objValue
    } else if (Array.isArray(objValue) && Array.isArray(srcValue)) {
      if (
        objValue.some(
          (item) => item && typeof item === "object" && "source" in item,
        )
      ) {
        const normalizeSources = (source): string[] =>
          (Array.isArray(source)
            ? source
            : typeof source === "string"
              ? [source]
              : []
          ).map((s) =>
            typeof s === "string" && s.length > 1 ? s.replace(/\/$/, "") : s,
          )
        const normalizeRuleKey = (item) =>
          JSON.stringify([
            normalizeSources(item?.source),
            typeof item?.target === "string" ? item.target : null,
          ])
        const merged = [...objValue]
        const existingKeys = new Set(objValue.map(normalizeRuleKey))
        const existingSourceTargets = new Set<string>()
        const existingFnSingleSources = new Set<string>()
        const existingFnSourceSets = new Set<string>()
        for (const item of objValue) {
          const itemSources = normalizeSources(item?.source)
          if (typeof item?.target === "string") {
            for (const s of itemSources) {
              existingSourceTargets.add(JSON.stringify([s, item.target]))
            }
          } else if (typeof item?.target === "function") {
            const hasNonRoot = itemSources.some((s) => s !== "/")
            if (hasNonRoot) {
              existingFnSourceSets.add(JSON.stringify(itemSources))
            }
            for (const s of itemSources) {
              if (s !== "/") {
                existingFnSingleSources.add(s)
              }
            }
          }
        }
        for (const item of srcValue) {
          const itemSources = normalizeSources(item?.source)
          const key = normalizeRuleKey(item)
          if (
            existingKeys.has(key) ||
            existingFnSourceSets.has(JSON.stringify(itemSources))
          ) {
            continue
          }
          const filteredSources = itemSources.filter((s) => {
            if (
              typeof item?.target === "string" &&
              existingSourceTargets.has(JSON.stringify([s, item.target]))
            ) {
              return false
            }
            if (s !== "/" && existingFnSingleSources.has(s)) {
              return false
            }
            return true
          })
          if (itemSources.length > 0 && filteredSources.length === 0) {
            continue
          }
          existingKeys.add(key)
          merged.push(
            filteredSources.length === itemSources.length
              ? item
              : { ...item, source: filteredSources },
          )
        }
        return merged
      }
      return srcValue
    }
  }) as Rules
}

export function getRulesCount(rules: Rules) {
  let index = 0
  Object.keys(rules).map((key) => {
    const rule = rules[key]
    Object.keys(rule).map((item) => {
      if (Array.isArray(rule[item])) {
        index += rule[item].length
      }
    })
  })
  return index
}

export function getRemoteRules() {
  return new Promise<string>(async (resolve, reject) => {
    const config = await getConfig()
    try {
      let url = getRadarRulesUrl(config.rsshubDomain)
      
      if (config.rsshubAccessControl.accessKey) {
        const path = new URL(url).pathname
        const code = new MD5().update(path + config.rsshubAccessControl.accessKey).digest("hex")
        url = `${url}?code=${code}`
      }

      const res = await fetch(url)
      resolve(res.text())
    } catch (error) {
      reject(error)
    }
  })
}
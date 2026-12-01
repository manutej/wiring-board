// @ts-check
/**
 * Typed contract for wiring-board. These JSDoc typedefs mirror
 * ../../schemas/board.schema.json and ../../schemas/config.schema.json.
 * The JSON Schemas are the public contract; these types keep the engine honest
 * under `tsc --noEmit` (checkJs, strict).
 */

/** @typedef {"doc"|"interface"|"implementation"|"transport"|"client"|"test"|"config"|"filesystem"|"other"} LayerKind */
/** @typedef {"restates"|"calls"|"implements"|"documents"|"tests"|"depends"|"configures"|"contains"} EdgeKind */
/** @typedef {"P1"|"P2"|"P3"} Severity */
/** @typedef {"break"|"inconsistency"|"risk"|"unglued"|"dead"|"opportunity"} FindingKind */
/** @typedef {"CONFIRMED"|"UNCERTAIN"|"UNVERIFIED"|"INTENTIONAL"|"REFUTED"} Verdict */
/** @typedef {"none"|"names"|"hand"|"construction"} GlueLevel */

/**
 * @typedef {Object} Layer
 * @property {string} id
 * @property {string} label
 * @property {LayerKind} [kind]
 * @property {string} [color]
 * @property {string} [source]   how the names were extracted, in one line
 */

/**
 * @typedef {Object} GraphNode
 * @property {string} id          `${layer}:${name}`
 * @property {string} layer
 * @property {string} name
 * @property {string} anchor      repo-relative `path:line`
 * @property {string} [detail]
 * @property {Record<string,string>} [attrs]
 * @property {string[]} [alsoAt]  further anchors where the same name was found
 * @property {string[]} [findings] finding ids that name this node (filled by build)
 */

/**
 * @typedef {Object} GraphEdge
 * @property {string} from
 * @property {string} to
 * @property {EdgeKind} kind
 * @property {string} [anchor]
 * @property {string} [join]      id of the join rule that produced it
 */

/**
 * @typedef {Object} JoinStats
 * @property {number} edges
 * @property {number} fromLinked   distinct from-nodes with ≥1 edge from this join
 * @property {number} toLinked     distinct to-nodes with ≥1 edge from this join
 * @property {number} unresolved   call sites / cells / imports that matched nothing
 * @property {number} [external]   imports of modules outside the repository (import joins only)
 */

/**
 * @typedef {Object} JoinSummary
 * @property {string} id
 * @property {string} from
 * @property {string} to
 * @property {EdgeKind} kind
 * @property {string} type
 * @property {string} [description]
 * @property {JoinStats} stats
 */

/**
 * @typedef {Object} Unresolved
 * @property {string} join
 * @property {string} anchor
 * @property {string} target
 * @property {string} reason
 */

/**
 * @typedef {Object} ExtractionStats
 * @property {number} filesScanned
 * @property {number} linesScanned
 * @property {number} filesMatched
 * @property {Record<string, number>} perLayer
 */

/**
 * @typedef {Object} Graph
 * @property {string} version
 * @property {string} generatedAt
 * @property {string} [title]
 * @property {{name?:string, repo?:string, commit?:string}} [subject]
 * @property {Layer[]} layers
 * @property {GraphNode[]} nodes
 * @property {GraphEdge[]} edges
 * @property {JoinSummary[]} joins
 * @property {Unresolved[]} unresolved
 * @property {ExtractionStats} extraction
 */

/**
 * @typedef {Object} EvidenceItem
 * @property {string} [anchor]   a line in a file
 * @property {string} [command]  or the command whose output is the evidence
 * @property {string} quote
 * @property {string[]} [highlight]
 */

/**
 * @typedef {Object} EvidenceSide
 * @property {string} label
 * @property {EvidenceItem[]} items
 */

/**
 * @typedef {Object} Finding
 * @property {string} id
 * @property {string} dimension
 * @property {FindingKind} kind
 * @property {Severity} severity
 * @property {Verdict} verdict
 * @property {string} title
 * @property {string[]} anchors
 * @property {boolean} [intentional]
 * @property {string} [repro]
 * @property {string[]} [nodes]
 * @property {{left: EvidenceSide, right: EvidenceSide, verdict?: string}} [evidence]
 * @property {string} [note]
 */

/**
 * @typedef {Object} Glue
 * @property {string} pair
 * @property {string[]} [layers]
 * @property {GlueLevel} level
 * @property {string} check
 * @property {string} [sees]
 * @property {string[]} [findings]
 */

/**
 * @typedef {Object} Meta
 * @property {string} title
 * @property {string} [lede]
 * @property {{name?:string, repo?:string, commit?:string}} [subject]
 * @property {{value:string, label:string}[]} [stats]
 * @property {{sees?:string[], cannotSee?:string[], confirmation?:string[]}} [method]
 * @property {{accent?:string}} [theme]
 * @property {string[]} [layerOrder]
 */

/**
 * @typedef {Object} Overlay
 * @property {Partial<Meta>} [meta]
 * @property {{id:string,label?:string}[]} [dimensions]
 * @property {Finding[]} [findings]
 * @property {Glue[]} [glue]
 * @property {string[]} [spotlights]
 */

/**
 * @typedef {Graph & {meta: Meta, dimensions: {id:string,label?:string}[], findings: Finding[], glue: Glue[], spotlights: string[]}} Board
 */

// ---------- config ----------

/**
 * @typedef {string | {op:"replace", pattern:string, flags?:string, with:string}} NormalizeStep
 */

/**
 * @typedef {Object} RegexExtractor
 * @property {"regex"} type
 * @property {string[]} include
 * @property {string[]} [exclude]
 * @property {string} pattern
 * @property {string} [flags]
 * @property {string} name          template: $1, $<group>, ${file}, ${stem}, ${dir}
 * @property {string} [detail]
 * @property {Record<string,string>} [attrs]
 * @property {NormalizeStep[]} [normalize]  applied to the expanded name
 */

/**
 * @typedef {Object} TableExtractor
 * @property {"markdown-table"} type
 * @property {string[]} include
 * @property {string[]} [exclude]
 * @property {string} nameColumn      header of the column that names the row
 * @property {Record<string,string>} cells  layerId -> header text
 */

/**
 * @typedef {Object} FilesExtractor
 * @property {"files"} type
 * @property {string[]} include
 * @property {string[]} [exclude]
 * @property {"path"|"stem"|"dir"} [nameAs]
 */

/** @typedef {RegexExtractor | TableExtractor | FilesExtractor} Extractor */

/**
 * @typedef {Object} LayerConfig
 * @property {string} id
 * @property {string} label
 * @property {LayerKind} [kind]
 * @property {string} [color]
 * @property {string} [source]
 * @property {Extractor[]} extract
 */

/**
 * @typedef {Object} JoinConfigBase
 * @property {string} id
 * @property {string} from
 * @property {string} to
 * @property {EdgeKind} [kind]
 * @property {string} [description]
 * @property {NormalizeStep[]} [normalize]
 */

/** @typedef {JoinConfigBase & {type:"exact", normalizeFrom?:NormalizeStep[], normalizeTo?:NormalizeStep[]}} ExactJoin */
/** @typedef {JoinConfigBase & {type:"call-site", include:string[], exclude?:string[], pattern:string, flags?:string, target:string, scope?:"file"|"nearest-preceding"}} CallSiteJoin */
/** @typedef {JoinConfigBase & {type:"cells", match?:"exact"|"longest-prefix", stripPrefix?:string[], empty?:string[]}} CellsJoin */
/** @typedef {JoinConfigBase & {type:"import", include:string[], exclude?:string[], pattern:string, flags?:string, target:string, extensions?:string[], indexFiles?:string[], dotted?:boolean, rootPrefixes?:string[], sourceRoots?:string[], members?:string}} ImportJoin */
/** @typedef {ExactJoin | CallSiteJoin | CellsJoin | ImportJoin} JoinConfig */

/**
 * @typedef {Object} Config
 * @property {string} [title]
 * @property {{name?:string, repo?:string, commit?:string}} [subject]
 * @property {string} [root]
 * @property {string[]} [exclude]
 * @property {number} [maxFileBytes]
 * @property {LayerConfig[]} layers
 * @property {JoinConfig[]} [joins]
 */

export {};

/**
 * @seer-pm/sdk – SDK for the Seer prediction market protocol
 */
export type { Execution } from "./execution";
export type {
  Question,
  VerificationStatus,
  VerificationResult,
  MarketOffChainFields,
  Market,
  SerializedMarket,
} from "./market-types";
export { MarketStatus, serializeMarket, deserializeMarket } from "./market-types";
export {
  getCreateMarketExecution,
  getCreateProposalExecution,
  getCreateMarketParams,
  getMarketFactoryAddress,
  getAllFactoryAddressesForProfile,
  isOfficialMarketFactory,
  getFutarchyFactoryAddress,
  MARKET_FACTORY_KEY,
  FUTARCHY_FACTORY_KEY,
  CIRCLES_FACTORY_KEY,
  getProposalName,
  generateTokenName,
  MISC_CATEGORY,
  WEATHER_CATEGORY,
  MARKET_CATEGORIES,
} from "./create-market";
export type { CreateMarketProps, CreateMarketParams, FactoryKey } from "./create-market";
export { validateNewMarket } from "./validate-new-market";
export type { NewMarketValidationIssue } from "./validate-new-market";
export {
  INVALID_RESULT_OUTCOME,
  INVALID_RESULT_OUTCOME_TEXT,
  MarketTypes,
  getMarketName,
  getMarketStatus,
  getOutcomes,
  getQuestionParts,
  getMarketUnit,
  getMarketType,
  hasOutcomes,
  hasOpenQuestions,
  hasAllUnansweredQuestions,
  isInDispute,
  isWaitingResults,
  getClosingTime,
  getTemplateByMarketType,
  isMarketReliable,
  isInvalidOutcome,
  isCompleteSetMarket,
  getMultiScalarEstimate,
  getRedeemedPrice,
  isParentBranchLost,
} from "./market";
export {
  generateBasicPartition,
  generateWinningOutcomeIndexes,
  getPositionId,
} from "./conditional-tokens";
export { STATUS_TEXTS, MARKET_TYPES_TEXTS, MARKET_TYPES_DESCRIPTION } from "./market-texts";
export type { OnChainMarket } from "./on-chain-market";
export { mapOnChainMarket } from "./on-chain-market";
export {
  FUTARCHY_LP_PAIRS_MAPPING,
  getCollateralByIndex,
  getLiquidityPair,
  getLiquidityPairForToken,
  getMarketAllPoolsPairs,
  getMarketPoolsPairs,
  getOutcomePoolPairs,
  getOutcomeSwapCollaterals,
  getToken0Token1,
  getTokensPairKey,
} from "./market-pools";
export type { Token0Token1, PoolLiquidity, OutcomeSwapCollaterals } from "./market-pools";
export {
  UNISWAP_V3_POOL_INIT_CODE_HASH,
  POOL_FACTORY_ADDRESSES,
  computePoolAddress,
  getComputedPoolAddressesForMarket,
} from "./pool-address";
export {
  getBlockExplorerUrl,
  getPoolExplorerUrl,
  getTokenExplorerUrl,
} from "./explorer-urls";
export { tickSpacingForFeeTier } from "./fee-tier";
export {
  ANSWERED_TOO_SOON,
  INVALID_RESULT,
  REALITY_TEMPLATE_MULTIPLE_SELECT,
  REALITY_TEMPLATE_SINGLE_SELECT,
  REALITY_TEMPLATE_UINT,
  displayScalarBound,
  encodeOutcomes,
  encodeQuestionText,
  decodeQuestion,
  decodeOutcomes,
  escapeJson,
  formatOutcome,
  getAnswerText,
  getAnswerTextFromMarket,
  getCurrentBond,
  getMultiSelectAnswers,
  getQuestionStatus,
  getRealityLink,
  hasInjectedParameters,
  isFinalized,
  isQuestionOpen,
  isQuestionUnanswered,
  isQuestionInDispute,
  isQuestionPending,
  isScalarBoundInWei,
  unescapeJson,
} from "./reality";
export type { FormEventOutcomeValue, Outcome } from "./reality";
export { getResolveMarketExecution } from "./resolve-market";
export {
  CHAIN_ROUTERS,
  getRouterAddress,
  getRedeemRouter,
  routerAddressMap,
  getRouterAddresses,
} from "./router-addresses";
export type { MarketLike, RouterAddressMap, RouterTypes } from "./router-addresses";
export { getRedeemExecution } from "./redeem-positions";
export type { GetRedeemExecutionParams } from "./redeem-positions";
export { getMergeExecution } from "./merge-positions";
export type { GetMergeExecutionParams } from "./merge-positions";
export { getSplitExecution } from "./split-position";
export type { GetSplitExecutionParams } from "./split-position";
export {
  NATIVE_TOKEN,
  TOKENS_BY_CHAIN,
  DEFAULT_COLLATERAL_PROFILE,
  configureCollateral,
  getCollateralProfiles,
  getCollateralProfileByName,
  getDefaultCollateralProfile,
  getAllPrimaryCollaterals,
  getActiveCollateralProfile,
  getActiveCollateralProfileName,
  getActivePrimaryCollateral,
  getCollateralTokenForSwap,
  getCollateralSymbol,
  hasAltCollateral,
} from "./collateral";
export type { Token, CollateralProfile } from "./collateral";
export { WRAPPED_OUTCOME_TOKEN_DECIMALS, EMPTY_TOKEN } from "./tokens";
export type { TokenTransfer } from "./tokens";
export { getTokenInfo, getTokensInfo } from "./token-info";
export type { GetTokenResult } from "./token-info";
export { fetchNeededApprovals, getApprovals7702 } from "./approvals";
export type { ApprovalInfo, GetApprovals7702Props } from "./approvals";
export {
  fetchAmmQuote,
  getCollateralPerShare,
  getOutcomeTokenVolume,
} from "./quote";
export type { QuoteTradeResult, AmmQuoteTradeFn, Psm3Leg, Psm3TradeType } from "./quote";
export { AmmTrade, quoteAmmTrade } from "./amm-trade";
export type { QuoteAmmTradeParams, V4HookParams } from "./amm-trade";
export {
  executeAmmTrade,
  tradeTokens,
  buildTradeBatches7702,
  buildTradeCalls7702,
  buildAmmTradeExecution,
  getMaximumAmountIn,
  getTradeApprovals7702,
  getAmmTradeExecution,
  getWrappedCreditsExecution,
} from "./execute-trade";
export type {
  TradeTokensProps,
  GetTradeApprovals7702Params,
} from "./execute-trade";
export {
  getTradeAmountIn,
  getTradeAmountOut,
  getTradeTokenIn,
  getTradeTokenOut,
  getTradeApproveTokenAddress,
  getMinimumAmountOut,
  TradeType,
} from "./trade-utils";
export {
  PSM3_ADDRESS,
  PSM3_ABI,
  PSM3_REFERRAL_CODE,
  isPsm3SwapToken,
  previewPsm3SwapExactIn,
  previewPsm3SwapExactOut,
  fetchPsm3AvailableLiquidity,
  fetchPsm3MaxAmountIn,
  getPsm3LiquidityErrorMessage,
  Psm3InsufficientLiquidityError,
  buildPsm3SwapExactInExecution,
  buildPsm3SwapExactOutExecution,
  buildPsm3SwapExecution,
  applySlippageToleranceDown,
  applySlippageToleranceUp,
  getPsm3Address,
} from "./psm3";
export { fetchPsm3AmmQuote } from "./psm3-composite-quote";
export {
  SKY_MAINNET_TOKENS,
  USDS_PSM_WRAPPER_ADDRESS,
  SKY_PSM_HALTED,
  getSkyMainnetSymbol,
  getUsdsOutForUsdc,
  getUsdsInForUsdc,
  getUsdcOutForUsds,
  fetchSkyPsmFees,
  quoteSkyMainnet,
  fetchSkyMainnetLiquidity,
  exceedsSkyMainnetLiquidity,
  buildSkyMainnetSteps,
} from "./sky-mainnet";
export type {
  SkyMainnetSymbol,
  SkyPsmFees,
  SkyMainnetQuote,
  SkyMainnetLiquidity,
  SkyMainnetStep,
} from "./sky-mainnet";
export {
  compareCompleteSetRoutes,
  MIN_COMPLETE_SET_SAVINGS_PERCENT,
  fetchBestCompleteSetQuote,
  fetchCompleteSetAlternativeQuote,
  getOppositeOutcomeIndex,
  getInvalidOutcomeIndex,
  getCompleteSetRoutingDisabledReasons,
  getMintToCoverDisabledReasons,
  getOutcomeToken,
  getSplitCollateralDisabledReasons,
  getSplitSpendTokens,
  getSplitSteps,
  isCompleteSetRoutingEnabled,
  isMintToCoverRoutingEnabled,
  isSplitCollateralEnabled,
  searchMinimalAmountForTargetNetOut,
} from "./complete-set-quote";
export type {
  CompleteSetLeftover,
  CompleteSetLeg,
  CompleteSetQuoteResult,
  CompleteSetRoute,
  CompleteSetSplitStep,
} from "./complete-set-quote";
export { buildMintToCoverQuote, isMintToCoverEligible } from "./mint-to-cover";
export {
  APPROVE_GAS,
  BATCH_GAS_BUDGET,
  MAX_SPLIT_OUTCOMES,
  SPLIT_GAS_PER_OUTCOME,
  SWAP_GAS,
  estimateSplitGas,
  packByGas,
  packUnits,
} from "./batch-gas";
export type { CallUnit } from "./batch-gas";
export type { MintToCoverEligibilityParams, MintToCoverParams, MintToCoverStatus } from "./mint-to-cover";
export {
  buildPsm3CompositeTradeCalls7702,
  executePsm3CompositeTrade,
  getPsm3CompositeApprovalTokens,
} from "./psm3-composite-trade";
export {
  buildCompleteSetTradeBatches7702,
  buildCompleteSetTradeCalls7702,
  countCompleteSetBatches,
  executeCompleteSetTrade,
  getCompleteSetApprovalTokens,
} from "./complete-set-trade";
export { getNewMarketFromLogs, getNewProposalFromLogs } from "./events";
export { marketAbi } from "@seer-pm/contracts-ts/market-factory";
export type { SupportedChain, SupportedChains } from "./chains";
export { isOpStack } from "./chains";
export {
  configurePublicRpcUrls,
  getPublicClientForChain,
  isPublicClientChainSupported,
} from "./public-client";
export { getTokenSwapResult, getTokenPriceFromSwap, getTokenPrice } from "./token-price";
export {
  isOdd,
  rescaleOdds,
  normalizeOdds,
  getMarketOdds,
  getMarketEstimate,
  getOutcomePricesFromPools,
} from "./market-odds";
export type { OutcomePricePool } from "./market-odds";
export { getMarketPositions } from "./get-market-positions";
export type { MarketPosition } from "./get-market-positions";
export { getWinningPositions } from "./get-winning-positions";
export type { WinningPositionInput, WinningPositionsResult } from "./get-winning-positions";
export { decimalToFraction, encodeSqrtRatioX96, sqrtPriceX96ToPrice } from "./liquidity-utils";
export { tickToPrice } from "./tick-math";
export {
  getVolumeUntilPrice,
  getPriceFromVolume,
  clampOutcomePoolPrice,
  type PoolVolumeInfo,
  type PoolTick,
} from "./pool-volume";
export {
  estimateFromOdds,
  targetOddsFromEstimate,
  getCurrentEstimateFromOdds,
  simulateEstimateFromPrices,
  isEstimateReached,
  isPriceReached,
  getPoolLegDirection,
  FILL_TO_ESTIMATE_EPSILON,
  FILL_TO_ESTIMATE_PRICE_TOLERANCE,
} from "./fill-to-estimate-math";
export type { TargetOddsResult, PoolLegDirection } from "./fill-to-estimate-math";
export {
  buildFillToEstimatePlan,
  buildFillToEstimateLegEstimates,
  estimatePeakCollateralUse,
  isFillToEstimateEnabled,
  getFillToEstimateCollateral,
  getNormalizedTradeableOdds,
  getEstimateFromNormalizedOdds,
} from "./fill-to-estimate-plan";
export type {
  FillToEstimateLeg,
  FillToEstimateLegEstimate,
  FillToEstimatePlan,
  FillToEstimateBalances,
  FillToEstimatePoolData,
  BuildFillToEstimatePlanParams,
  FillToEstimateLegKind,
} from "./fill-to-estimate-plan";
export {
  buildFillToEstimateCalls7702,
  executeFillToEstimate,
  getFillToEstimateApprovalTokens,
  quoteFillToEstimateWithin,
  requoteWithinLimit,
} from "./fill-to-estimate-trade";
export type {
  FillToEstimateExecutionOptions,
  FillToEstimateLegExecutionStatus,
  FillToEstimateLegTrade,
  FillToEstimateTradeParams,
  QuotedFillToEstimate,
} from "./fill-to-estimate-trade";
export {
  configureCredits,
  DEFAULT_CREDITS_PROFILE,
  getActiveCreditsManagerAddress,
  getActiveCreditsProfileName,
  getActiveCreditsSymbol,
  getActiveCreditsTokenAddress,
  hasTradingCredits,
  isTradingCredits,
} from "./trading-credits";
export type { CreditsProfileName } from "./trading-credits";

// Curate / TCR
export { CURATE_STATUS, type CurateStatus, isCurateStatus } from "./curate-status";

// Transaction notification abstractions (UI-agnostic)
export type {
  TxNotificationMessage,
  TxNotificationConfig,
  TxNotificationResult,
  TxNotifierFn,
  TxBatchNotifierFn,
} from "./tx-notifier";
export type { NotifierFn, NotifierResult } from "./notifier";

// Markets fetch (search + get by id/slug)
export {
  fetchMarkets,
  fetchMarket,
  type FetchMarketParams,
  type JsonMarketsResult,
  type MarketsResult,
} from "./markets-fetch";
export { fetchChartData, type PoolHourDatasSets } from "./chart-data";

export {
  fetchPortfolioPositions,
  fetchPortfolioValue,
  fetchPortfolioPnL,
} from "./portfolio-fetch";
export type {
  PortfolioChainId,
  PortfolioLpLeg,
  PortfolioPosition,
  PortfolioPnLPeriod,
  PortfolioPnLData,
  PortfolioValueApiResponse,
  TransactionData,
} from "./portfolio-types";
export {
  reconstructSplitMergeRedeemFromTransfers,
  liquidityPoolTxKey,
  v4LegKey,
  type V4Legs,
  type ReconstructSplitMergeRedeemOptions,
} from "./reconstruct-split-merge-redeem";
export { getMappings, type MarketDataMapping } from "./get-mappings";

// Subgraph: endpoints, clients, token price from subgraph
export {
  initApiHost,
  getAppSubgraphUrl,
  graphQLClient,
  curateGraphQLClient,
  uniswapGraphQLClient,
  swaprGraphQLClient,
  orderBookGraphQLClient,
  uniswapV4GraphQLClient,
  realityGraphQLClient,
  getSubgraphUrl,
  getTokenPriceFromSubgraph,
} from "./subgraph";
export type { AppSubgraphType, SubgraphTypes } from "./subgraph";
export { CHAIN_IDS } from "./subgraph";

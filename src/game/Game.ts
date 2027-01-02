import { wholeNumber } from './numberText.ts';
import { SimMath } from './simMath.ts';
import { addFcr, castShare } from './fcr.ts';
import { terrorCaps } from './terrorCaps.ts';
import { Container, Graphics, type Application } from 'pixi.js';
import { createArt, type Art } from './art.ts';
import { audioReport, diabloWarns, initAudio, areaMaterial, itemSound, isMuted, listen, loadItemSounds, mutedLine, loadSounds, loadVoice, play, playAmbience, playMusic, setMusicRate, setNight, speak, toggleMute, wakeAudio } from './audio.ts';
import { monsterType, useDifficulty, useMonsterData } from './bestiary.ts';
import { ClassArtBank, compositeIdle, loadClass, loadHero, loadLook } from './classes/art.ts';
import { compositeLook, gearLoadsOf, holdsPlay, keepOnly, loadHeroLook, loadIdleLook, pinLooks, playsMode, playTimings, timingsIn, type HeroAnim, type HeroLook, type PlayTimings } from './classes/gear.ts';
import { kitFor, ROSTER, type ClassName, type Kit, type SkillId } from './classes/index.ts';
import { warlockReport } from './classes/warlockInstalled.ts';
import { TARGET_RANGE, type PlayerMode, type SkillDef } from './classes/kit.ts';
import { ClassSelect, rememberClass, rememberedClass } from './classSelect.ts';
import { debugDifficulty, DIFFICULTY, DIFFICULTY_NAMES, freshStartLine, keptLine, keptNote, nextDifficulty, type Difficulty } from './difficulty.ts';
import { DisplayHold, gpuTextureBytes, hideDisplayBack, showDisplayBack } from './display.ts';
import { DROPS, nearestEnemies, resisted, resistPenaltyOf } from './combat.ts';
import { redressDoubles } from './companions.ts';
import { heroDebuffs } from './debuffs.ts';
import { afflictionTint, chillSlow, clearAfflictions, newPlayerAfflictions, playerPoisoned, updatePlayerAfflictions } from './playerAfflictions.ts';
import { PROBE, probeDeath, probeFrame, probePoison } from './balanceProbe.ts';
import { deathCause, deathLines, describeDeath, notePoison, resurrectCauseLine, type DeathCause } from './deathCause.ts';
import { deathCost, deathScreenLines } from './deathScreen.ts';
import { baalLines, fastClearRow, openedLine, summaryOf, tierClearBanner } from './endLines.ts';
import { heldDrop } from './dropGuard.ts';
import { inventoryFound, inventoryHintDue } from './inventoryHint.ts';
import { freshStartDeclined, freshStartDue, keptNoteDue, showPlainFreshStart } from './betaNote.ts';
import { DEBUG, frameSteps, frameTicks, GROUND_Z, MAX_FRAME, PHONE, TICK, TOUCH } from './config.ts';
import { updateCosmetics } from './cosmetics.ts';
import { between, Interpolation } from './interpolate.ts';
import { OWN_SLOT, worldPoint, type Intent, type Point, type PressHit, type Turn } from './intent.ts';
import { newHeroSlot, type HeroSlot } from './heroSlot.ts';
import { runTimers, schedule, spawnMissile, updateCorpses, updateFlashes, updateProjectiles, updateRings, updateMissiles, updateZones } from './effects.ts';
import { gatheredParts, gatherFloor } from './ending.ts';
import { nextTierRows, replayable, TIER_REDS, tierDeathWays, tierReds, type TierExit } from './tierWays.ts';
import { updateEnemies } from './enemies.ts';
import { ELITE_LEVELS, experienceGained, gainExperience, xpForLevel } from './experience.ts';
import { castDeathProcs, chargesLeft, gearAuraMissiles, gearCasts, gearCurseOverlays, gearReadyAt, gearStateMissiles, gearSkillKits, keepLifeShares, mercBodyResist, restoreCharges, spentCharges, treeLines, treePassives, updateGearSkills, wearGearAuras } from './gearSkills.ts';
import { heroBuffs } from './heroBuffs.ts';
import { gearRested, toggleGearRest } from './gearRest.ts';
import { GEAR_PASSIVES, rollProcs } from './gearHooks.ts';
import { BLEND_BAND, BORDER_SLACK, borderDistance, Ground, type Border } from './ground.ts';
import { SpatialGrid } from './grid.ts';
import type { CharacterActions, CharacterView, StashView } from './character.ts';
import { describeStats, type ChargesLeft } from './itemStats.ts';
import { closedLines, CRAFT_PICKS, CRAFT_UNLOCK, craftBase, craftDone, craftedName, eliteSockets, handicapMods, handicapText, lineOf, lineStats, raiseCost, socketsAt, TIER_NAMES, type CraftStep, type Tier } from './craft.ts';
import { CRAFT_ACT, CRAFT_NAME, craftHealing, craftTier, craftWorld, keepOutOfPools, offPools, PoolView, smithsSlain, takeHandicaps, waveTier } from './craftRun.ts';
import { claimable, craftEssences, craftOf, craftRecord, craftRefusedItem, craftStashTab, craftUnlocked, craftWonBy } from './craftSave.ts';
import { CraftPicks, TONE_COLOR, type CraftCardView, type CraftLineView, type CraftPickView } from './craftView.ts';
import { heroFps, HeroView, runFrames } from './heroView.ts';
import { currentKick, updateKick } from './kick.ts';
import { setWorldTextScale, useWorldFonts } from './worldText.ts';
import { batchWorld } from './worldBatch.ts';
import { ActCard } from './frontend/actCard.ts';
import { Frontend, type FrontendActions } from './frontend/index.ts';
import type { OnlineMenu } from './frontend/onlineScreen.ts';
import { filesSource, standInsSaid, storeMissing } from './menuFiles.ts';
import { ownFilesInUse } from './ownFiles/choice.ts';
import type { TerrorView } from './frontend/heroSelect.ts';
import { updates } from './frontend/updates.ts';
import { mountUpdateStatus } from './frontend/updateStatus.ts';
import { fitStock, type AutoTemperControls, type BulkRankQuote, type RankWareView } from './d2screens.ts';
import { formatTime, Hud, type GameOverActions, type GameOverView, type TownActions, type TownResurrect, type TradePanel, type WareView } from './hud.ts';
import { Input } from './input.ts';
import { inputMode } from './padPrompts.ts';
import { SteerWatch, type SteerFrame, type SteerSource } from './steerWatch.ts';
import { rumble } from './gamepad.ts';
import { installFakePad, PadControl } from './padControl.ts';
import { artScale, DEVICE_FIELD, MonsterBank } from './monsterBank.ts';
import { clearHostileMissiles, updateHostileMissiles } from './monsterMissiles.ts';
import { itemIcon, runeIcon, socketIcon, type FloorPickup, type ItemIcon } from './itemArt.ts';
import { itemWarmer, type WarmArt } from './itemWarm.ts';
import { CHARMS, fromStash as heldFromStash, INVENTORY, lift, put, roomFor, settle, STASH, STASH_TABS, type GridName, type StashPage } from './itemGrid.ts';
import type { SortMode } from './gridSort.ts';
import { canRepeatAutoTemper, nextAutoTemperStep, repeatAutoTemperLabel, type AutoTemperConfig, type AutoTemperProgress, type LastAutoTemper } from './autoTemper.ts';
import { betterTwins, collectedLine, collectionLine, isEthUpgrade, isKept, keepsTwin, keptCopy, lacks, NOTHING_TO_COLLECT, rollPerfection, SWAPPED_IN_PLACE, SWAPPED_TO_HAND, toCollect, uniqueSlot, uniquesKept } from './uniquesTab.ts';
import { collectedGemsLine, GEMS_NONE, GEMS_TAB_FULL, GEMS_TAB_NOTE, inventoryJewels } from './gemsTab.ts';
import { GEAR_SET_NO_ROOM, gearSetLines, gearSetsOf, setSize } from './gearSets.ts';
import { RESTORED, restorable } from './buildKept.ts';
import { areaAmbient, campLight, Lighting, useDrawnShift } from './lighting.ts';
import { lightBarTarget, monsterBarView, pickMonsterBar } from './monsterBar.ts';
import { showItemsOption } from './showItems.ts';
import { meterLines, meterPeak, newMeter, type DamageMeter } from './damageMeter.ts';
import { namedLines, sourceTree } from './damageLines.ts';
import { dpsOption, nextDpsMode, setDpsOption } from './dpsOption.ts';
import { DPS_LINES, type DpsView } from './dpsPanel.ts';
import type { TableLine } from './frontend/damageTable.ts';
import { gainLevelLife, keepTerrorVitality, lentManaPercent, liveRegen } from './life.ts';
import { heroMaxMana, maxMana } from './mana.ts';
import { appliedCastSpeed, MANA_KIT_FCR, newOverdrive, OVERDRIVE, stepOverdrive } from './overdrive.ts';
import {
  activeGear,
  applyGear,
  modTotals,
  type Mod,
  canEquip,
  displacedBy,
  dropItemLevel,
  equipSlotFor,
  fitsSlot,
  gearLevelUp,
  gearMana,
  gearProperties,
  gearTotals,
  levelledTotals,
  itemClasses,
  charmTotalsLines,
  isCharm,
  isEssence,
  isLarzuk,
  isStackable,
  isJewel,
  isWirtsLeg,
  makeUberCharm,
  stackCount,
  setCount,
  fillStacks,
  newId,
  useIdClock,
  SOCKET_REFUSALS,
  socketedText,
  isEthereal,
  suitsClass,
  workingCharms,
  type EquipSlot,
  type Item,
  type SocketRefusal,
  type StatTotals,
  heldType,
  craftedParts,
  describeItem,
} from './items.ts';
import {
  applyBoughtRank,
  applyPowerUps,
  applyRunPowerUps,
  rankState,
  buyPrice,
  gambleFor,
  gambleLevel,
  
  
  gamblePrice,
  loadSave,
  POWER_UP_IDS,
  charsiPays,
  POWER_UPS,
  
  endlessView,
  imbueCost,
  imbueFor,
  
  debugMercRanks,
  mercWares,
  nextRankCost,
  notInHardcore,
  NOT_IN_HARDCORE,
  powerUpCost,
  maxAffordableRanks,
  ranksCost,
  MAX_BULK_RANKS,
  charsiRevives,
  revivesLine,
  putBackLine,
  restock,
  restockLeft,
  runUnderway,
  
  buybackRoom,
  expireSold,
  soldOff,
  soldItems,
  startingAttributes,
  stockFor,
  unlockedDifficulties,
  writeSave,
  savedRun,
  
  bankSavedRun,
  dropRun,
  bestTimeFor,
  timeOnDifficulty,
  recordBestTime,
  keptHero,
  bankHero,
  standingBank,
  standingHero,
  runEndBack,
  heroStart,
  campSelf,
  oneHeroNote,
  oneHeroNoted,
  glowing,
  retiredOf,
  type RetiredHero,
  type Whose,
  charmRefusal,
  charmsOf,
  vendorPrice,
  
  gridItems,
  firstStashTab,
  stashTab,
  startOver,
  warlockKept,
  importSave,
  type Equipped,
  type PowerUpId,
  type Save,
} from './meta.ts';
import { absolveInRun, freeReset, heroGear, statsToReset, keepRedraft, keepRun, legitAgain, nextHeroLevel, nextMercLevel, pointsOver, redraftBuild, redraftTarget, RESET_PRICE_CAP, RESET_PRICE_STEP, resetPrice, sellAsks, tomesReached, trainingRedraft } from './meta.ts';
import { HERO, heroDoll, ownerOf, type GearOwner, type PaperDoll } from './paperDoll.ts';
import { loadHirelings, type HirelingsManifest } from './hirelingArt.ts';
import { mercDoll, mercOwner, mercWearer } from './mercGear.ts';
import { canPick, MERC_POOL, mercPick, mercRows, type MercView } from './mercView.ts';
import { hirelingDoll } from './mercDollOn.ts';
import { applyBuild, continueAfterReload, goOnPastBaal, redraftWritten, replayHero, restoreRun, takeContinueAfterReload, takeSnapshot, type RunHost, type SavedRun } from './resume.ts';
import { AGAIN_HIRE, type NpcMenuRow } from './npcMenu.ts';
import { AKARA_TRADE, akaraLines, STATS_DONE, type AkaraFacts, type AkaraKey } from './akaraMenu.ts';
import { continueLevel, exitNote, exitWarning, leaveNote, onPageHidden, RunGold, RunSaver, type LeaveCost } from './runSave.ts';
import { RESUME_FAILED_NOTE, saveWritable, takeSaveNote, tell, type SaveNote, unwritableLine } from './saveTrouble.ts';
import { takeLighterLine } from './sessionTrail.ts';
import {
  beginReplay,
  startRoll,
  bestTier,
  bestTierLine,
  freshTierHero,
  farmOf,
  offerAffixes,
  offerLabel,
  offersPay,
  replayName,
  runTier,
  settleTiers,
  terrorButton,
  terrorKeptLine,
  terrorOf,
  tierExitNote,
  tierItemLevel,
  tierLevel,
  TIER_DEATH_XP,
  tierLeft,
  tierLine,
  tierLost,
  tierName,
  tierResumed,
  tierRunName,
  tierRun,
  tierFarm,
  tierStart,
  TERROR_OFFERS,
  type TerrorOffer,
} from './terror.ts';
import { CowTrip, outOfRun } from './cowTier.ts';
import { FieldHue } from './fieldHue.ts';
import { heroTitle } from './titles.ts';
import { affixNames, beltShut, healShare, namedAffixes, payLine, rollAffixes, runPay } from './terrorAffixes.ts';
import { waveLine } from './terrorWaves.ts';
import { lastMinute, TIER_TIME_LIMIT, TierClock, TIME_UP_LINE, TIME_UP_TITLE, TIME_WARNING_TEXT } from './tierClock.ts';
import { DEPOSIT_DELAY, Deposits } from './goldDeposit.ts';
import { BELT_COLUMNS, BELT_SHUT_LINE, beltRows, boughtHealing, healingPotion, MANA_RULE_LINE, manaPotion, newBelt, POTION_MANA, resize, take } from './belt.ts';
import { akaraPotionsFor, akaraStockFor, BELT_SHUT_NOTE, boughtLine, boughtOf, HEALING_GRADES, NO_BELT_ROOM, POTION_PRICE, potionName, potionRefusal, takeBought, takeBoughtContinued } from './akaraWares.ts';
import { beltAutoRefill, loadBeltMix, missingForRefill, saveBeltMix, setBeltAutoRefill } from './beltPrefs.ts';
import { bestWishlistChoice, loadWishlist, redraftAutoPickOn, setRedraftAutoPick } from './wishlist.ts';
import { RESIST_POTIONS } from './potionStates.ts';
import { drink, dropItem, floorItemAt, landItems, layItem, manaPotionFor, MAX_ITEM_LEVEL, openEndChests, pitChest, pullActFloor, pullEndPile, refillEndPile, refilterFloor, resettleFloor, spawnPickup, sweepFloor, takeEndGear, takeEndLoot, undrawn, unparkFloor, updatePickups } from './pickups.ts';
import { PIT, pitTier, plainTier } from './pit.ts';
import { cullWorld, viewCentre } from './cull.ts';
import { rollThief, spawnThiefInto, THIEF_ARRIVES, THIEF_ART_WAIT, THIEF_ESCAPED, THIEF_KIND, ThiefArrows, thiefDue, type ThiefChase } from './thief.ts';
import { Shadows } from './shadows.ts';
import { holdsSkill, SKILLS, skillLevelBonus, skillsAtWork, updateSkills, type Learned } from './skills.ts';
import { autoSwap, carriedSwapState, freshSwapState, lastingSources, nextSwap, setAutoSwapLeftOut, type CastView, type SwapView } from './autoSwap.ts';
import { autoPotion, nextAutoPotionColumn } from './autoPotion.ts';
import { LASTING, readLasting } from './lastingCasts.ts';
import { cainFreed, cainGifts, cleanPage, evolutionsHeld, grantWings, hideGiven, hideOwed, hidePresents, letterOpen, lashGiven, lashOwed, lashPresents, hornsGiven, hornsOwed, maskGiven, maskOwed, maskPresents, PRESENTS_WANTED, presentsFound, STOLEN_PRESENTS, QUEST_GIFTS, QuestRun, questsReported, shardsFound, takePresent, takeShard, wearWings, wingsGranted, wingsWorn, type QuestHost, type QuestId } from './quests.ts';
import { completedKey, completedLine, devCainRecord, questLogView, SEARCH_LINES, tabOfRun } from './questLog.ts';
import { loadQuestLogArt } from './questLogPanel.ts';
import { isCodex, isQuestItem, questItemKind, searchItem, standardItem } from './questItems.ts';
import { applyGifts, copyLine, heldBound, REFUSALS, refusalLine, spentCopy, takeMalus, tomesRead, useQuestItem, type Handover, type QuestUse } from './cainRewards.ts';
import { addModPoint, freeUnheldMods, MAX_MOD_POINTS, modPoints, setSkillMod, skillModsOf } from './skillModSave.ts';
import { SKILL_MODS } from './skillMods.ts';
import { heroHitClass, updateAttack } from './attack.ts';
import { heroBlowSounds } from './blowSounds.ts';
import { attributesOf, heroNumbers, withGear, type GearPreview, type HeroNumbers } from './heroStats.ts';
import { shownDamage, shownGearDamage, shownRecharge } from './skillDamage.ts';
import type { D2Assets, FrontAssets } from './assets.ts';
import { asset, potionPicture, type ItemIconName, type TextColor, type UiArt } from './ui.ts';
import { serverLanguage, tr, trItem, trTitle } from './lang/index.ts';
import { d2Direction } from './sprites.ts';
import { SaveTransfer } from './saveTransfer.ts';
import { exportDue } from './keepSave.ts';
import { platformContext, ReportForm, type ReportContext } from './report.ts';
import { buildContext, charsiContext, gearContext, runContext, type RunStart } from './reportContext.ts';
import { newPlayer } from './player.ts';
import { Portal, Veil } from './portal.ts';
import { SIEGE_PACE } from './siege/pace.ts';
import { actJumpRow, continueDoor, doorLabel, infernalOpen, INFERNAL_NAME, jumpBanner, jumpLine, noteDepth, rollDoors, SIEGE_GATE_FELL, SIEGE_NAME, SIEGE_RULES, siegeActCleared, siegeEnded, siegeNextIn, siegeOf, siegePlace, siegePlayed, siegeResumes, siegeRows, siegeSaved, siegeStart, siegeTier, type SiegeDoor, type SiegeRun } from './siege/siege.ts';
import { siegeArrivalLine, siegeDeathLine, siegeEndLines } from './siege/screens.ts';
import { ExitPortalsView, type Box, type ExitLabel } from './exitPortals.ts';
import { boonBar, boonCharm, boonChestFound, boonKills, newBoons, restoreBoons, mainElement, saveBoons, weaponHero } from './siege/boons.ts';
import { offerRunLevel } from './siege/boonsRun.ts';
import { heldBoons } from './siege/boonsView.ts';
import { countdownSecond, floorDistance, heldEntry, lastBoss, offThePile, PORTAL_DELAY, PORTAL_HINT, PORTAL_OPENING, portalSpot, portalStep, portalTo, smithSpot, smithSpotBeside, type Spot } from './actPortal.ts';
import { runClock, winAtFall, winAtPortal, type WinRun, type Won } from './win.ts';
import { farewell, greeting, lootingHeld, onSmith, smithFor, SMITHS, SmithWalkUp, smithWares, type SmithId } from './smith.ts';
import { smithArt, SmithView } from './smithView.ts';
import { chestAtExits, chestWindow, onChest, StashChestView } from './stashChest.ts';
import { ShardScene, type ShardHost } from './shardView.ts';
import { rollSeed } from './shards.ts';
import { enterRun, newRunIds, runIdOf } from './runIds.ts';
import { runSeed, seededRandom, SimRandom, simRandom, useSimRandom } from './simRandom.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { onTyrael, tyraelByExits, tyraelDue, tyraelSpot, TyraelView } from './tyrael.ts';
import { HeroWings, loadWings, wingsPicture } from './wings.ts';
import { CardsRest, clearsScreen } from './keyRoute.ts';
import { beltOf, isKey, keyNote, keyOf, learnLayout, WASD_NOTE, WASD_SWAP_NOTE, wasdNoteDue } from './keys.ts';
import { activeSet, EMPTY_SET_NOTE, fillsSet, heldRefusal, holdsSetTwo, putAway, swapper, swapRefused, swapWeapons, weaponSet, type SetNumber, type SwapPlace } from './weaponSwap.ts';
import { arrivalSpot, CAMP_ROLES, campChosen, campEye, campMoveSpeed, DARK_WANDERER, Headway, heroSpots, inTalkReach, nearestSpot, NPC_ROOM, slide, voiceOf, WaypointWalkUp, withObstacles, type CampEye } from './camp.ts';
import { debugMercGear } from './mercKit.ts';
import { liftBeside } from './classes/paladin.ts';
import { activeMerc, bloodRavenFell, BUILT, debugHire, debugHireAll, EVENT_HIRE, EVENT_ONLY, gearOf, HIRE_LEVEL, hireable, hirePrice, MERC_NAMES, MERC_TYPE_NAMES, MERC_TYPES, mercFell, mercRose, reachAct, resurrect, resurrectPrice, SENT_BY, type MercType } from './hire.ts';
import { AURA_OFFSET, desertAuraArt } from './mercs/desert.ts';
import { bringMerc, castMercGear, dressMerc, healMerc, loadMercLook, loadMercNames, mercActiveAuras, mercBlowOf, mercGearAuraArt, mercGearCurseArt, mercGearProcKits, mercLevelWith, mercLife, mercName, mercOwnResistOf, mercOf as runMerc, mercSkillKits, mercSkillMissiles, mercStatus, reviveMerc, standingAuras, updateMerc, wareMerc, wearMerc, type MercStatus } from './merc.ts';
import { summonsOut } from './petPortraits.ts';
import { CampHero, heroesLeftOutNote } from './campHeroes.ts';
import { CAMP_HINT, CAMP_HINT_MS, CAMP_TOUCH_HINT, campHintAgain, campHintDue, WANDERER_HINT, wandererHintDue, wandererNamed, waypointFound, waypointInView } from './campHint.ts';
import { drawWaypointArrow } from './campCue.ts';
import { CampView, campArtFailed, CHRISTMAS_TREE_SPOT, loadCamp, type CampArt } from './campView.ts';
import { TRAINING_LABEL, terrorOpenNote, type WaypointStart, waypointStarts } from './waypointStarts.ts';
import { Automap, automapMemory, type AutomapScenery } from './automap.ts';
import { PathNet } from './paths.ts';
import { Scenery } from './scenery.ts';
import { opening } from './deferred.ts';
import { craftStretch, farmStretch, nextLook, PATH_SETS, pathSetOf, sameLook, stretchAt, trainingStretch, uberStretch, type Area, type Stretch } from './terrain.ts';
import { trMonster } from './randomUniques.ts';
import { countName, DUMMY_COUNTS, DUMMY_KINDS, immuneLine, nextOf, newTraining, setDummies, setTrainingTier, TRAINER_SPOT, TRAINING_ACT, TRAINING_EXIT_NOTE, trainingTier, trainingTiers, UNKILLABLE_NOTE, UNKILLABLE_OFF, UNKILLABLE_ON } from './trainingGround.ts';
import { builtinTrainingPresets, cycleDummyKind, dummyImmunityLabel, loadTrainingPresets, nearestTier, saveTrainingPreset, type TrainingPreset } from './trainingPresets.ts';
import { ACT_LENGTH, ACTS, Director } from './stage.ts';
import { COW_KING_AT, farmLevel, FARM_NAME } from './acts/cows.ts';
import { sideName } from './acts/index.ts';
import { TRISTRAM_LENGTH, TRISTRAM_NAME, tristramStretch } from './acts/tristram.ts';
import { MapWalls } from './tristramMap.ts';
import { WeatherView } from './weatherView.ts';
import { christmasLook, christmasOpen, christmasRun, hornsDropRun, resumedChristmas } from './christmas.ts';
import { GIFT_GIVEN, GIFT_TAKEN, giftDue } from './christmasGift.ts';
import { DIABLO_ANSWERS, LETTER_AGAIN, LETTER_LINES, LETTER_SENT, NOTHING_TO_TEMPER, OPEN_PRESENT, PICK_ITEM, PICK_LINE, treeName, WISH_LABELS, WISHES, WRITE_TO_DIABLO, type Wish } from './christmasLetter.ts';
import { CLASS_TREES, SKILL_PAGES } from './classes/trees.ts';
import { KRAMPUS_ARRIVES, KRAMPUS_ART_WAIT, KRAMPUS_KIND, KRAMPUS_SALT, krampusDue, presentLine, rollKrampus, spawnKrampusInto } from './krampus.ts';
import { HIDE_GIVEN, hideWaits, LASH_GIVEN, lashWaits, christmasArt, ChristmasTree, MASK_GIVEN, maskWaits, TREE_THANKS, treeWaits, type TreeManifest } from './christmasTree.ts';
import { worldSounds } from './worldSounds.ts';
import { CLASS_STEPS, groundOf, HeroSteps, stepKey, tileMaterials } from './footsteps.ts';
import { nightSounds } from './areas.ts';
import { tristramForTravel, TristramView, unloadTristram, type TristramArt } from './tristramView.ts';
import { AKARA_ASKS, AKARA_KEY, AKARA_THANKS, AKARA_VOICES, akaraWord, menuAfterRings, owned, questGivers, stoneReachable, stonesFor, treeFor, useKey } from './cainSearch.ts';
import { SearchScene } from './cainSearchView.ts';
import { carriesLeg, COW_MUSIC, Griswold, griswoldFind, offersShown, takeOffer, useLeg } from './cowLevel.ts';
import type { Element, Enemy, PassiveId, Player, World } from './types.ts';
import { GLOW_ALPHA, GLOW_OVERLAY, GLOW_SCALE, RESTARTED_AT_99 } from './glow.ts';
import { missileManifest, takeMissile } from './missiles.ts';
import { RidingOverlay } from './classes/upkeep.ts';
import { applyRedraft, describeRedraft, evolutionBans, redraftChoices, redraftRoom, type Rarity } from './upgrades.ts';
import { applyChoice, autoAssign, autoAssignChest, damageAttribute, bankPoints, banksPoints, spendPoints, type Attribute, buildComplete, passiveBonus, passiveSlots, skillSlots, syncPassives, catalystOf, CLASS_ATTRIBUTES, choiceKey, describeChoice, evolutionLine, evolutionState, newBuild, offerStatus, openChest, openPitChest, PASSIVES, rollLevelUp, settleBanked, statPointsRoom, wantsSecondPick, firstCardSkills, type Build, type ChestLine, type ChestRoll, type Fill } from './upgrades.ts';
import { actMoment, type VoiceMoment } from './voice.ts';
import { autoStats, setAutoStats, watchAutoStats } from './autoStats.ts';
import { endPull, setEndPull, watchEndPull } from './endPull.ts';
import { openChests, setOpenChests, watchOpenChests } from './openChests.ts';
import { SaleTally } from './autoSell.ts';
import { filtering, filterKeeps, fromAutoSell, lootAction, lootCommand, lootCommanded, withTwinChoice, type LootAction, type TwinChoice } from './lootFilter.ts';
import { viewScale, type RenderScale } from './renderScale.ts';
import { attempt, diagnostics, loadedWithin, noteError, settled, within } from './diagnostics.ts';
import { apply, commit, newActionSeed, shopMissing, type ActionBody, type ActionEnv, type ActionResult, type Done } from './saveActions.ts';
import { readAction } from './online/actionCheck.ts';
import { ON_A_HAND } from './online/sync.ts';
import { redraftShown, type OpenRedraft } from './redraftSteps.ts';
import { stableJson } from '../../online/src/saveHash.ts';
import { deviceClaims } from './online/claim.ts';
import { IN_APP } from './ownFiles/moved.ts';
import { electrobunSignInCancel, signInUrl, takeSignInReturn } from './online/providerSignIn.ts';
import { liveCopyApi, liveCopyHere, onlineApi } from './online/config.ts';
import { onlineOffered } from './online/closing.ts';
import { copyLiveSaves, enterWithLive, liveClient, markLiveReturn, takeLiveReturn, type LiveReturn } from './online/liveCopy.ts';
import { turnstileToken } from './online/turnstile.ts';
import { pagePlatform } from './online/platform.ts';
import { actDiag, noteActBegan, noteActTick, noteUnpressed, pageSession } from './online/pageSession.ts';
import { enterOnline, leaveOnline, onlineClient, onlineHere, shut } from './online/page.ts';
import { OnlineRun, RUN_KEY, STEP_EVERY, STEP_UPTO, TAIL_KEY, TRAIL_EVERY, type GameEnd } from './online/run.ts';
import { packSender, sendBetaPack } from './online/betaPack.ts';
import {
  BACK_TITLE,
  CAMP_FULL,
  CAMP_OLD,
  CAMP_APP_FILES,
  CAMP_OLD_APP,
  CAMP_OWN_FILES,
  CAMP_UNREACHABLE,
  CAMP_RUN_ELSEWHERE,
  campClosed,
  campUpdating,
  CLOSED,
  CONNECTION_BACK,
  connectionLost,
  ELSEWHERE,
  LAY_TO_REST_ASK,
  LAY_TO_REST_OFFER,
  LAY_TO_REST_SOON,
  LOCKED,
  LOCKED_ELSEWHERE,
  lostEnded,
  MODE_LINE,
  NEVER_KILLS,
  OLD,
  ONLINE_BACK,
  PACK_FAILED,
  PACK_PREPARING,
  ONLINE_BACK_APP,
  onlineAs,
  ownerLine,
  RUN_UPDATING,
  runKeptUpdating,
  pauseLine,
  pauseShown,
  pauseWarn,
  unrankedLine,
  unrankedPopup,
  secondsLeft,
  SERVER_ENDED,
  OFFICIAL_APP_NEEDED,
  D2R_ACCOUNT,
  START_REFUSED,
  startSoon,
  tooManyRuns,
  STARTING,
  TAIL_ALIVE,
  TAIL_DIED,
  TRAINING_ONLINE,
  updateIn,
  UPDATING_TITLE,
  type OwnerLine,
  type Popup,
} from './online/lines.ts';
import { onlineBook } from './online/book.ts';
import { ONLINE_RECORD_PLAYER, setWsRunActionEnv, type Answer, type OnlineAccount, type OnlineClient, type OnlineNotice, type RunAsk, type RunEnded, type SignInProvider, type UpdateNotice } from './online/api.ts';
import { clockText, minutesTo, NOTICE_EVERY_MS, NoticeBoard, readNotice } from './online/notice.ts';
import { UpdateCountdown } from './online/updateCountdown.ts';
import { BUILD_ID } from './build.ts';
import { makeRecord, mercCharsi, runPace, statsFrom, type MercInput } from './leaderboard.ts';
import { inspectActions, inspectHoldsSwap, inspectMerc, inspectMercPanel, inspectView } from './leaderboardInspect.ts';
import { LeaderboardScreen } from './leaderboardScreen.ts';
import { standingMarks } from './leaderboardView.ts';
import { saveItems, standing, type Standing } from './saveCheck.ts';
import type { StoredRun } from '../leaderboard/api.ts';
import { FINALE_ACT_NAME, type RunRecord } from '../leaderboard/record.ts';
import { chaseSpent } from './chase.ts';
import { cloneFor, cloneSlain, isSoj, sojSold, sojUncounted, startSojLedger, WALKS_LINE } from './clone.ts';
import { essenceRow, essenceStacks, intoCount } from './essences.ts';
import { FINALE_COST, finaleOf, heldLines, KEY_CODES, keyRow, ORGAN_CODES, pandemoniumItem, takenLine, takePandemonium, uberOf } from './pandemonium.ts';
import { primesSlain } from './uberTristram.ts';
import { FINALE_NAME, UBER_LEVELS, UBERS } from './acts/pandemonium.ts';
import { lifeAct, lifeCheckIn, lifeEnd } from './hcLife.ts';
import { newRunId } from './leaderboardId.ts';
import { keepFinite } from './finite.ts';
import { FAILING_NOTICE, FrameGuard } from './frameGuard.ts';
import { subHashes } from './subCheck.ts';
import { describeStalls } from './frameStats.ts';
import { guardLeaving, leaveOnPurpose } from './leaveGuard.ts';
import { HARDCORE_CLOSED_LINE, hardcoreRefusal, hardcoreRunRefusal, hardcoreWarning, reloadInto, takeCampAfterReload } from './modeSwitch.ts';
import { buryAll, endsForGood, fallenOf, HARDCORE_DEATH_LINE, hardcoreDeath } from './hardcoreDeath.ts';
import { hardcore, onlinePage, saveKeys, saveMode, type SaveMode } from './saveMode.ts';
import { graves } from './campGraves.ts';
import { AGAIN_MODE, hardcoreBeenTo, WANDERER_FADE, WANDERER_WALK, wandererLine } from './darkWanderer.ts';
import { anvilView, upgradeRefusal } from './forgeView.ts';
import { anvilItem, awayItems, essencesOf, forgePrice, giveEssences, owedItems, storedForgeItems } from './forgeAnvil.ts';
import { forgeable, itemCapLines, itemTemperLines } from './forge.ts';
import type { ForgeActions } from './d2screens.ts';
import { heldByLine, lineOwner, temperCap, TEMPER_COST, type ForgeAct, type ForgeRefusal, type HellforgeOutcome, type TemperLine } from '../leaderboard/forge.ts';
import { checksum, partsOf, type Checksum, type SumBeside } from './checksum.ts';
import { fineNumbers, floorCheck } from './fineCheck.ts';
import type { BatchCheck } from '../../online/src/batchCheck.ts';
import { minionsOf, minionsUp } from './minions.ts';
import { compare, compareRows, KEEP_MIN, keepResult, keptResultNote, newSample, noteHit, noteSetup, SETTLE, windowDone, windowOpens, type KeptResult, type Measure, type WindowSample } from './trainingCompare.ts';
import { bodiesOf } from './summonBodies.ts';
import { decodeArgs, encodeArgs, namesGone, SCREEN_CALLS, SCREEN_EXITS, type Command, type GameCall, type ItemIndex, type ItemRef, type ScreenName } from './commands.ts';
import { clampMoveVector, createScreenGuard, isIllegalMoveVector, stripDebugHandles } from './anticheatGuards.ts';
import { ActRecorder, LOG_VERSION, quantizeIntent, type ActLog, type Seen } from './inputLog.ts';
import { dataHash } from './dataHash.ts';
import { sealedJson } from './saveSeal.ts';
import { timeLockstep } from './timings.ts';
import { keepScreenAwake } from './screenAwake.ts';

// 'travel': between acts (HOR-132), the run stands still behind the fade and D2's loading screen.
// 'camp': the Rogue Encampment between runs (HOR-1129, camp.ts), walked with no monsters and no clock.
type State = 'select' | 'loading' | 'playing' | 'levelUp' | 'paused' | 'dead' | 'town' | 'character' | 'travel' | 'camp';

/**
 * How startClass starts from a saved run: putting it back ('resume', CONTINUE), the hero going on from her bank past Baal
 * into the next difficulty ('onward', HOR-465), the hero from her bank into Act I of any other difficulty she has open
 * ('start', HOR-2240), or a Terror tier run's start ('terror', HOR-558).
 */
type StartMode = 'resume' | 'onward' | 'start' | 'terror' | 'training' | 'siege';

/** How long a Siege's fast act's "+6 tiers" stands in gold under its tier (world seconds, HOR-8155). */
const SIEGE_JUMP_SHOWN = 4;
/** How long a Siege's tier stands in gold as it rises (world seconds, HOR-8155). */
const SIEGE_RISE_SHOWN = 1.5;
/** The banner as an endgame level's portals open (HOR-8155, HOR-8286). */
const EXITS_LINE = 'The blue portal takes you home with everything. A red one goes on';

/** Where a portal at an endgame level's end leads (HOR-8286): home, a Siege door's act, the Pit's tiers, another craft. */
type ExitWay = TierExit | 'door' | 'again';

/** D2's front end opened ahead of the game (Game.openFrontend), and how the game takes it over. */
export interface EarlyFrontend {
  frontend: Frontend | null;
  /** Why there's no front end (menuFiles.ts, HOR-2524): the plain class select stands in. */
  plain: string | null;
  attach(game: Game): void;
  /** The hero whose saved run a lost display's reload goes straight back into (display.ts, HOR-197/314), if it was one. */
  continuing: Kit | null;
  /** A switch of save (modeSwitch.ts, HOR-3532) reloaded the page into the other mode's camp: past the title, into it. */
  camp: boolean;
}

/** Whether this page goes through the camp (camp.ts campChosen): an online page always does (HOR-8196). */
const campWay = () => campChosen(new URLSearchParams(location.search), navigator.webdriver, !!onlineHere());

/** Said over the campfire when the camp's pictures failed to load (HOR-8196): the camp tries again on the next way in. */
export const CAMP_ART_FAILED: Popup = {
  title: "THE CAMP DIDN'T LOAD",
  text: "Some of the Rogue Encampment's pictures didn't load, so the campfire stands in. The camp tries again after your next run, and reloading the page tries at once.",
};

/** What a switch of save says (Game.switchMode): it's on its way, or why not yet, or why not here. */
export type ModeSwitchAnswer = 'switching' | 'here' | 'busy' | { warning: string } | { refused: string };

/** How long the camp's one-time note on the class's one hero stays up (HOR-2275): two lines' worth of reading. */
const ONE_HERO_NOTE_MS = 12000;
/** Online play's update banners (HOR-7716): a warning, the shut and online back, each held up 10 s whatever comes after. */
const ONLINE_UPDATE_BANNER = { key: 'online-update', ms: 10_000, hold: true } as const;
/**
 * The floor's glow in a run lies in the world layer over the preset rooms' and stamps' floor pieces (GROUND_Z + 1) and
 * their shadows (+ 1.5), so fires and missiles light them as they light the ground; under flat props, rings, bodies and
 * drops, as when it lay under the whole layer. Over the scene's ground, the glow lit only the ground and the paths, and
 * in a fight's light the pieces showed as hard-edged dark patches (the owner, 30 Oct, on the HOR-4917 preview).
 */
const RUN_GLOW_Z = GROUND_Z + 1.75;
// Resurrect clears this much room around the player.
/** Larzuk's menu stands this many world units over his feet, over his head (HOR-3185). */
const TRAINER_HEIGHT = 110;

/** How far outside a blocking prop's footprint a portal or a smith stands (HOR-721). */
const PORTAL_ROOM = 8;
/** Tristram's portal back stands this far off where she came in (HOR-2032), into the town: not on her heels. */
const PORTAL_BACK_OFF = { x: -64, y: 0 };
const REVIVE_CLEARANCE = 260;
const INVENTORY_FULL_COOLDOWN = 3000;
/** Where a replaced mercenary's gear went (HOR-2347, meta.ts keepGear), as the camp is told under his name. */
type GearPlace = 'inventory' | 'stash' | 'both';
const GEAR_KEPT: Record<GearPlace, (name: string) => string> = {
  inventory: (name) => `${name}'s gear is in your inventory`,
  stash: (name) => `${name}'s gear is in your stash`,
  both: (name) => `${name}'s gear is in your inventory and stash`,
};
/** Kashya's armed hire line's end (HOR-2347): the one replaced leaves, handing back what he wore if he wore anything. */
const leaves = (name: string, geared: boolean) => (geared ? `${name} leaves and returns the gear` : `${name} leaves`);
// World units from a clicked spot at which the hero counts as arrived.
const ARRIVE_DISTANCE = 6;
// Charsi's wares that aren't items.json bases, drawn from the UI's inventory art or a floor pickup's.
const UI_WARES: Record<string, ItemIconName> = { Gold: 'gold', 'Full Rejuvenation Potion': 'potion', 'Small Charm': 'charm' };
const PICKUP_WARES: Record<string, FloorPickup> = { 'Healing Potion': 'potion', 'Scroll of Town Portal': 'scroll' };
// While running, a cast animation plays at most this often so the run cycle still reads; standing, they chain like D2's.
const CAST_REST_MOVING = 0.6;
/** How long the pad's pick of a skill to rest stays framed on the strip (HOR-511), ms. */
const PAD_PICK_MS = 4000;
/**
 * Chests and level-ups carried over from the act before wait this long into the next (world time), so its title card
 * reads first rather than under a chest's haul or the level-up cards.
 */
const ARRIVAL_HOLD = 2.5;
/**
 * The hero's line as an act comes into view (HOR-177) waits for its title card to read, and the one over a fallen act
 * boss for his death cry (world time, seconds).
 */
const ACT_LINE_DELAY = 2.5;
const BOSS_LINE_DELAY = 1;
/** How long the act's title card stands (frontend.css #act-card's animation). */
const ACT_CARD_SECONDS = 5;
/** The acts' numerals, for where a portal leads (actPortal.ts portalTo). */
const ACT_NUMERALS = ACTS.map((act) => act.numeral);
/** The fade to black before the loading screen, and back to the run after it (seconds, real time). */
const FADE_OUT = 0.5;
const FADE_IN = 0.6;
/** The loading screen holds the run at most this long for the next act's art; past it, the act's own wait takes over. */
const TRAVEL_LOAD_LIMIT = 30;
/**
 * Hardcore's camp at night (HOR-3538): its fires' light reaches this share of the camp's own (campView.ts CAMP_FIRE,
 * HOR-3672: objects.txt's 19 subtiles for a torch, past the hero's own 13), so each lights its own ground as a beacon
 * and the camp between them is dark.
 * The light map's falloff (lighting.ts) is the run's, made for D2's day, under which a whole radius lit the camp grey.
 */
const NIGHT_FIRES = 0.5;
/** Seconds from a Hardcore hero's death cry to Diablo's warning (HOR-3538, dieForGood), as his taunt follows his yell. */
const DEATH_WARNING_DELAY = 1.2;
/**
 * A change of hero round the camp's bonfire (HOR-1223): its fade through black and back (seconds, real time), the
 * camera's glide onto her as it lifts, and how long the black waits at most for the ring to stand whole again (ms).
 */
const SWAP_DOWN = 0.2;
const SWAP_UP = 0.3;
const SWAP_GLIDE = 0.5;
const SWAP_RING_WAIT = 400;
/** How long the black waits at most for her art (ms): past it, the hero played stays (HOR-2699). */
const SWAP_LOAD_LIMIT = 12_000;
/**
 * The floor past the camp's map (HOR-1222): the Blood Moor's, whose tiles D2's Rogue Encampment lies among (tiles.json
 * by area id; the same Act I grass as the town's own outskirts).
 */
const CAMP_GROUND = 'blood-moor';
/** Charsi's panel while the hero carries a Horadric Malus she'd take (HOR-2411): where to look, in gold. */
const MALUS_NOTE = 'The Malus pays for an Imbue';
// Charsi's Forge's words (HOR-6256): her refusals and what a try did, in her info box.
const ANVIL_REFUSAL = "That can't go on the anvil";
/** An item put on the anvil with no room anywhere to put it back to (HOR-8939): it stays in the hand. */
const ANVIL_NO_ROOM = 'No room for it';
const ANVIL_EMPTY = 'Put an item on the anvil to temper it';
const NO_ESSENCE = 'You need a Burning Essence of Terror';
/** Too few essences for a try that costs `cost`. */
const essenceShort = (cost: number) => (cost === 1 ? NO_ESSENCE : `You need ${cost} Burning Essences of Terror`);
const FORGE_STALE = 'Item updated to its last Forge result';
/** A magic item's tempers reset (HOR-6743) and what they cost given back, as the camp opens or a run starts. */
const FORGE_REFUND_ONE = 'Charsi returned a Burning Essence of Terror';
/** The least time between two Forge syncs at a run's start (HOR-6719): a stale item costs at most this long's runs. */
const FORGE_RESYNC_MS = 10 * 60_000;
/** QoL suite #12: Auto-Temper's offline animation pace between steps (ms). */
const AUTO_TEMPER_MS = 140;
const FORGE_REFUND = 'Charsi returned # Burning Essences of Terror';
/** The Christmas tree's present of Burning Essences (HOR-9090), in its banner: how many, as the Forge's count reads. */
const GIFT_ESSENCES_LINE = 'Burning Essences of Terror: #';

/** Where the tree's menu stands (HOR-9204): its foot over the tree's star (christmasTree.ts CONE's top), in world px. */
const TREE_MENU_ABOVE = -300;
/** A temper that took, before the line it raised (the owner, 5 Nov: "It took" read as though the line was taken away). */
const TEMPER_TOOK = 'Raised:';
const UPGRADED = 'Base upgraded';
/** Undo last temper's word (HOR-7782), before the line it took the temper back from. */
const TEMPER_UNDONE = 'Taken back:';
/**
 * Her Forge's line on her menu (HOR-7784, the owner, 12 Nov: "rework the temper ui to be more friendly as suggested"):
 * one window with every service, where each had a line of its own before (HOR-6256).
 */
const FORGE_LINE = 'Forge';
const FORGE_NOTE = 'Temper and improve items';
/** Her Trade line's note (the owner, 5 Nov: "where is normal charsi stuff like sell, ranks"): what her window holds. */
const CHARSI_TRADE_NOTE = 'Ranks, buy and sell';
/** Tools of the Trade's words (HOR-8111): her line's note, its refusal, and the run's ends. */
const CRAFT_NOTE = 'Craft an item in the River of Flame';
/** How long the camp's word on the run the blue portal ended stays up (HOR-8735). */
const ARRIVAL_NOTE_MS = 10_000;
/** How long the camp says a move came undone because a run is under way elsewhere (HOR-9011): long enough to read. */
const RUN_ELSEWHERE_MS = 8000;
/** A portal at an endgame level's end goes through on a second press within this long of the first (HOR-8738). */
const EXIT_CONFIRM_MS = 5000;
/** How often the HUD's panels over the field are read for the end's portals' names (hudPanels, HOR-9240), in ms. */
const PANELS_EVERY_MS = 250;
/** What the armed portal says over its label (HOR-8738). */
const EXIT_CONFIRM_CLICK = 'Click again to enter';
const EXIT_CONFIRM_TAP = 'Tap again to enter';
/** Tools of the Trade's greyed row at Charsi before it opens (HOR-8740). */
const CRAFT_OPENS = 'Clear Terror 100 to open';
/** The clear that opens Tools of the Trade, or The Infernal Siege, says so under its line (HOR-8740). */
const CRAFT_OPENED = 'Tools of the Trade is open: see Charsi';
const INFERNAL_OPENED = "The Infernal Siege is open on the waypoint's Act V tab";
/** Leaving a craft run, which is never kept (HOR-8740): the Esc menu's line and SAVE AND EXIT's popup. */
const CRAFT_EXIT_NOTE: SaveNote = {
  title: 'Leave the craft?',
  text: 'Leaving ends this craft: its item and the essences spent on it are lost.',
};
const CRAFT_SHUT = 'Tools of the Trade opens once your hero clears Terror 100';
/** Tools of the Trade's red portal where The Smith fell (HOR-8286): another craft. */
const CRAFT_AGAIN = 'Craft Again';
/** Online, as The Smith falls: the item is made once its run is proven (saveActions.ts craftClaim), Charsi's Collect. */
const CRAFT_PROVING = 'Your crafted item waits with Charsi in the camp';
const CRAFT_LOST_LINE = 'The item you were crafting is lost';
const CRAFT_COLLECT = 'Collect your crafted item';
/** Offline, the item made as The Smith fell with no room for it (HOR-8624): Charsi keeps it. */
const CRAFT_NO_ROOM = 'No room for your crafted item: collect it from Charsi in the camp';
/** A new craft refused while the last one's item waits to be claimed (HOR-8618, saveActions.ts craftOpen). */
const CRAFT_WAITING = 'Collect your crafted item from Charsi first';
/**
 * Online, Collect answered for an item whose run the server hasn't given it for yet, or refused (HOR-8618's follow-up,
 * saveActions.ts craftRefused): said once pressed, and under Collect's line after; the class may craft again. Collect
 * asks again each time (craftClaim tries a record marked refused again), so the words say only that (HOR-8682: no
 * word of proofs or refusals to a player).
 */
const CRAFT_REFUSED = "Charsi can't hand this item over yet. Try Collect again later";
const CRAFT_REFUSED_NOTE = 'Not ready yet';
const FORGE_SAID: Record<'missed' | 'cleaned' | HellforgeOutcome, { text: string; color: TextColor }> = {
  missed: { text: 'The temper failed', color: 'grey' },
  cleaned: { text: 'All tempers removed', color: 'white' },
  brick: { text: 'All tempers lost', color: 'red' },
  god: { text: 'All tempers doubled', color: 'gold' },
};
const FORGE_REFUSALS: Record<string, string> = {
  no_lines: 'Nothing on this item can be tempered',
  magic: "Magic items can't be tempered",
  // HOR-6749: an older save loaded after several tries on the item.
  // (HOR-6784: for good, and the item still works: players read "locked" as the item lost. Two lines at most.)
  locked: "Locked for good after an older save was loaded. The item still works",
  nothing: 'This item has no tempers',
  // HOR-7782: Undo after anything but a temper that took.
  no_undo: 'Undo only takes back a temper that just landed',
  used: 'This item has used its Hellforge',
  no_upgrade: 'No stronger base for this item',
  refused: 'The Forge refused this item',
};
/** Temper's refusal at the item's own cap (HOR-7782), and the Hellforge's under it. */
const TEMPER_STOPS_AT = 'Temper stops at #';
const HELLFORGE_NEEDS = 'The Hellforge needs # tempers';
/** What a Forge try says over the anvil (d2screens.ts ForgeActions.act): its words, their colour, the line it raised. */
type ForgeSaid = { text: string; color: TextColor; line?: string };
/**
 * Moving on to the next D2 area within an act (HOR-146), it's laid out beyond the screen's edge all round and the hero
 * walks into it, as D2's areas meet at a border (HOR-163). One who kites in circles and never reaches it has it close in
 * on her: the last area's ground shrinks away over this many seconds at most, or by the time the act moves on again.
 */
const AREA_CLOSE = 60;
/** A border closes in over this many seconds at least, however short the area (Act V's go by every ten seconds or so). */
const AREA_CLOSE_MIN = 8;
/** One the act has already moved on past (its art was late) closes the rest of the way within this many seconds. */
const AREA_HURRY = 4;
/** The next area's art starts loading this many seconds of act time before it comes up. */
const AREA_PRELOAD = 20;

/** The border into the next area as it closes in (HOR-163): its radius runs down to `until` over `duration`. */
interface AreaBorder {
  /** The stretch of the act it leads into. */
  to: Stretch;
  edge: Border;
  until: number;
  /** Seconds since it was laid out, and how long it takes to close. */
  time: number;
  duration: number;
}

/**
 * Whose Charsi's window is open (HOR-129). Her upgrades are the account's, so the main menu sells only those; gear is
 * each hero's own, so it's reached with a hero: picked at the campfire, or the one a run just ended with.
 */
interface TradeScope {
  /** The hero whose paper doll, and Charsi's gear for whom, the window shows; null for the upgrades alone. */
  cls: ClassName | null;
  /** Whether she sells her permanent upgrades too. */
  upgrades: boolean;
  /** Where Esc, Close or her Cancel goes, after her farewell. */
  back: () => void;
  /** The plain town card's way out, without D2's store art. */
  leaveLabel: string;
  /** Portrait's tab as it opens: Charsi's store, or the hero's inventory (the campfire's INVENTORY). */
  startOn?: 'store' | 'inventory';
  /** From a run's death or victory screen (HOR-198): another run with the same hero and difficulty, a key away. */
  again?: () => void;
  /**
   * The act's smith by its portal, mid-run (HOR-489, smith.ts): her name, greeting and farewell in Charsi's place, the
   * run's hero and the stash, and none of Charsi's permanent ranks. Absent, it's Charsi's own window.
   */
  smith?: SmithId;
  /**
   * Over the run with no smith (HOR-8700, stashChest.ts): the stash chest at a Siege act boss's fall. The run's hero and
   * its HUD and music under it, as a smith's window has them (midRunWindow).
   */
  midRun?: true;
  /** One panel beside the hero's (HOR-1130, hud.ts TradeGear only): the camp's Charsi, Gheed or stash chest. */
  only?: TradePanel;
  /** Whose window it is when it's neither Charsi's nor a smith's (the camp's Gheed, its stash): the name, and her voice's keys. */
  keeper?: { name: string; greeting: string | null; farewell: string | null };
  /**
   * Mid-run, where D2's captain would resurrect (HOR-1687): an act's smith by the portal, Charsi's after Baal or a tier.
   * Her window has a Resurrect line while the class's mercenary is dead.
   */
  resurrects?: true;
  /** Her greeting already said (HOR-6256: her menu in the camp said it as it opened). */
  greeted?: true;
}

/**
 * A paper doll's owner's gear, as gearActions moves it (HOR-1690): the doll and its rules, what's worn, and how a change
 * is saved and felt (the hero's re-dresses her, changeGear).
 */
interface OwnerGear {
  doll: PaperDoll;
  worn: Equipped;
  change: (mutate: () => void) => void;
}

/**
 * PLAY ONLINE's actions for the main menu (HOR-7088, frontend/onlineScreen.ts): the server's client (the online page's
 * own, or the build's), into an online camp, the device's offline saves read for the wings and glow, and Turnstile:
 * the website's widget, or none in the desktop app, whose main process gets its own (desktop/online.ts). Google and
 * Discord (HOR-7092): the desktop app's main process signs in in the system browser; the website's page goes to the
 * provider and comes back with a code, traded for its session as the page opens (online/providerSignIn.ts), and the
 * menu then opens PLAY ONLINE on its own.
 */
function onlineActions(): NonNullable<FrontendActions['online']> {
  const page = onlineHere();
  const back = IN_APP ? null : takeSignInReturn();
  // The beta (HOR-8709): its sign-in is live's, with the page's one client to live, whose session stays in memory for
  // COPY MY LIVE SAVE. A Google or Discord sign-in that came back was live's (`takeLiveReturn`): PLAY ONLINE's one
  // sign-in, traded with live and then entered on the beta, or COPY MY LIVE SAVE's, whose screens open again.
  const beta = liveCopyHere();
  const live = beta ? liveClient() : null;
  const liveBack = back && beta ? takeLiveReturn() : null;
  // Traded at once: the code lasts two minutes, and the title waits for a key.
  // A refusal names its provider (HOR-7092).
  const trade = (client: OnlineClient | null) =>
    back
      ? 'code' in back
        ? (client ?? page?.client ?? onlineClient()!).handoff(back.code, back.verifier).then((answer) => ({ ...answer, body: { ...answer.body, provider: back.provider } }))
        : Promise.resolve({ status: 401, body: { error: back.error, provider: back.provider } })
      : null;
  let returned: Promise<Answer<{ account?: OnlineAccount; created?: boolean; provider?: SignInProvider }>> | null = liveBack === 'copy' ? null : trade(liveBack === 'signin' ? live : null);
  let liveReturned: Promise<Answer<{ account?: OnlineAccount; created?: boolean; provider?: SignInProvider }>> | null = liveBack === 'copy' ? trade(live) : null;
  /**
   * Google or Discord on `api`'s server: the desktop app's main process signs in in the system browser; the website's
   * page goes and comes back, `kind` saying whose live sign-in it was (the beta's, HOR-8709), none for the build's own.
   */
  const withProvider = (client: OnlineClient, api: string, kind: LiveReturn | null, lang: () => 'en' | 'ko') => {
    const transport = client.transport;
    return IN_APP
      ? transport.signInWith && { signInWith: (provider: SignInProvider) => transport.signInWith!(provider, lang()), cancelSignIn: () => transport.cancelSignIn?.() }
      : {
          ...(() => {
            const cancel = electrobunSignInCancel();
            return cancel ? { cancelSignIn: cancel } : {};
          })(),
          signInWith: async (provider: SignInProvider) => {
            const url = await signInUrl(api, provider);
            if (!url) return { status: 401, body: { error: 'failed' } };
            if (kind && !markLiveReturn(kind)) return { status: 401, body: { error: 'failed' } };
            // The build's own sign-in: no word left over from a live one sends its way back to live.
            if (!kind) takeLiveReturn();
            leaveOnPurpose(() => location.assign(url));
            return null;
          },
        };
  };
  /** Turnstile for a code's request to `client`'s server: its widget on the website; the desktop app's main process asks its own. */
  const turnstileFor = (client: OnlineClient, lang: () => 'en' | 'ko') => {
    let siteKey: Promise<string | null> | null = null;
    return async (ask?: (box: HTMLElement | null) => void) => {
      if (IN_APP) return '';
      siteKey ??= client.health().then((answer) => answer.body.turnstileSiteKey ?? null);
      const key = await siteKey;
      if (!key) siteKey = null;
      return key ? turnstileToken(key, lang(), ask) : null;
    };
  };
  return {
    account: page?.account ?? null,
    mode: page?.mode ?? null,
    offline: () => leaveOnline(true),
    returning: () => !page && !!returned,
    liveReturning: () => !!liveReturned,
    // COPY MY LIVE SAVE (HOR-8709), the beta's alone: PLAY ONLINE's screens on live's server, with the page's one client
    // to live (signed in already from the beta's sign-in while the page or app runs), and the hand-over to this build's
    // (the beta's) server.
    ...(live && {
      liveCopy: () => {
        const lang = () => serverLanguage();
        const menu: OnlineMenu = {
          client: live,
          lang,
          enter: () => {},
          claims: () => [],
          ...withProvider(live, liveCopyApi(), 'copy', lang),
          returned: () => {
            const answer = liveReturned;
            liveReturned = null;
            return answer;
          },
          // Live's own Turnstile widget, on the website; the desktop app's main process asks live's /turnstile itself.
          turnstile: turnstileFor(live, lang),
        };
        return {
          menu,
          give: (mode: SaveMode, save: Record<string, unknown>, replace: boolean) => (page?.client ?? onlineClient()!).betaCopy(mode, save, replace),
          // An online page of that mode holds the save before in memory: it opens again into its camp, which loads the copy.
          copied: (mode: SaveMode) => {
            if (page?.mode !== mode) return false;
            enterOnline(mode);
            return true;
          },
        };
      },
    }),
    menu: () => {
      const client = page?.client ?? onlineClient()!;
      const lang = () => serverLanguage();
      return {
        client,
        lang,
        enter: (mode) => enterOnline(mode),
        claims: () => deviceClaims(),
        ...(page && { left: (why?: 'deleted') => leaveOnline(false, why) }),
        // The beta's sign-in is live's (HOR-8709): Google, Discord and Turnstile on live's server, then entered on the
        // beta's with live's session, the live saves copied the first time. Else the build's own server's.
        ...(live
          ? {
              ...withProvider(live, liveCopyApi(), 'signin', lang),
              turnstile: turnstileFor(live, lang),
              live: { auth: live, enter: () => enterWithLive(live, client), copy: () => copyLiveSaves(live, client), signOut: () => live.signOut() },
            }
          : { ...withProvider(client, onlineApi()!, null, lang), turnstile: turnstileFor(client, lang) }),
        returned: () => {
          const answer = returned;
          returned = null;
          return answer;
        },
      };
    },
  };
}

/** How often a re-draft step left waiting looks whether its answer came (Game.redraftAgainIfLost, HOR-8083). */
const REDRAFT_LOOK_MS = 250;

/** An online re-draft's screens (HOR-7599, Game.redraftOnline): her own hero for the cards, the HUD's build to put back, what follows, and which re-draft it is. */
interface Drafting {
  world: World;
  shown: Build;
  then?: () => void;
  onRun: boolean;
  bound: Difficulty | undefined;
}

/** The desktop app's RE-EXTRACT (preload.ts d2app.reextract, HOR-8373): null on the website and in an older app. */
function appReextract(): (() => Promise<void>) | null {
  const app = (globalThis as { d2app?: { reextract?(): Promise<void> } }).d2app;
  return app?.reextract ? () => app.reextract!() : null;
}

/** How a popup of online play's is answered (Game.onlineSay): its OK, a safe way first, and one of a kind at once. */
interface OnlineWays {
  ok?: () => void;
  okLabel?: string;
  cancel?: string;
  no?: () => void;
  key?: string;
}

/**
 * The game's calls that do nothing while the run is paused (HOR-8144), so a press of one then is never logged. A pause
 * (the Esc menu, a hidden page) is the one state of a run its replay never stands in: no command makes it, so the replay
 * plays on, 'playing', where the page stood paused. O and D2's Party button open the mercenary's panel only in play
 * (toggleMerc), W and the I / II toggle swap nowhere paused (weaponSwap.ts swapper), a belt's potion is drunk in play
 * alone (drinkFrom), and the pad's interact walks nowhere (padInteract). Logged, each was played in the replay: a player's
 * honest Barbarian (17 Nov): O pressed on the Esc menu, the page did nothing and played on, and the replay opened the
 * panel and stood there ("the run steps a tick where the replay stands in 'character'"), the run refused.
 */
const HELD_BY_PAUSE: ReadonlySet<GameCall> = new Set<GameCall>(['merc', 'swap', 'drink', 'interact']);

/**
 * What a saved tier run holds that ending it loses (HOR-8176): a saved Uber Tristram run's organs, a Pandemonium level's
 * keys, in its taken offer (pandemonium.ts finaleOf, uberOf). Said on the waypoint's second click.
 */
function savedSpent(run: { run: { terror?: unknown } }, record: { offers: readonly { finale?: true; uber?: unknown }[] } | null | undefined): { spent?: 'organs' | 'keys' } {
  if (run.run.terror === undefined || !record) return {};
  if (record.offers.some((o) => o.finale)) return { spent: 'organs' };
  if (record.offers.some((o) => o.uber)) return { spent: 'keys' };
  return {};
}

export class Game {
  private app: Application;
  private art: Art;
  private ui: UiArt | null;
  private input = new Input();
  /**
   * This machine's player's hero's own state (HOR-1656, heroSlot.ts): her kit, build, experience, level, owed hands and
   * chests and where a click sent her, read and written through the accessors below. Made on first use, so a Game
   * built without its constructor (a test's) has one too.
   */
  private heroSlot?: HeroSlot;
  private get hero(): HeroSlot {
    return (this.heroSlot ??= newHeroSlot());
  }
  /** Where a mouse click sent the hero, until reached or a key takes over. */
  private get walkTarget() {
    return this.hero.walkTarget;
  }
  private set walkTarget(to: HeroSlot['walkTarget']) {
    this.hero.walkTarget = to;
  }
  /** The feet of the shrine a click was on (HOR-1400): held down, she keeps on to them rather than to the cursor. */
  private shrineGoal: { x: number; y: number } | null = null;
  private hud = new Hud();
  private ground: Ground;
  /**
   * Where the act's terrain is (HOR-146): the stretch of the act the run's clock is in, the one whose ground the hero
   * stands on, and the border closing in between that and the next (HOR-163).
   */
  private terrain: { stretch: Stretch; here: Stretch; border: AreaBorder | null } | null = null;
  private shadows: Shadows;
  private lighting = new Lighting();
  /** D2's rain and snow (HOR-4916): over the world and under the HUD, and the splashes on the floor's water. */
  private weather = new WeatherView();
  /** The camp's Christmas tree while the event runs (HOR-9087), and scenery.json, whose snowfield holds its pine. */
  private christmasTree: ChristmasTree | null = null;
  private sceneryManifest: TreeManifest | null = null;
  /** This frame's time as the weather falls by it: the frame's own while the world steps, none while it stands (tick). */
  private weatherSeconds = 0;
  private scenery: Scenery;
  /** D2's automap over the run (HOR-336): Tab, the mini panel's Automap or the touch button, its mode kept (HOR-2407). */
  private automap = new Automap(undefined, undefined, automapMemory);
  /** The floor tile on a tile, for the automap's D2 cels (HOR-357); one function, not one a frame. */
  private floorAt = (tx: number, ty: number) => this.ground.tileAt(tx, ty);
  /** Her footsteps (HOR-4950), and tiles.json's floor tiles' materials they sound of. */
  private steps = new HeroSteps();
  private floorMaterials = new Map<string, (number | undefined)[]>();
  /**
   * The world, moved by the camera every frame. A render group of its own (HOR-286): the camera's move is one transform
   * for Pixi, rather than every body, gem and tree on the floor recomputed each frame.
   */
  private layer = new Container({ sortableChildren: true, isRenderGroup: true });
  /**
   * The floor's names (pickups.ts: gear and chests), over the world and moved with it. Apart from it so the Cow tier's
   * hue, which turns the field (paintHue), leaves a rare's name yellow and a magic one's blue (HOR-968).
   */
  private labels = new Container({ sortableChildren: true });
  /** The field: floor, shadows, glow and world, which the Cow tier's hue turns (paintHue); the names and HUD stay out. */
  private scene = new Container();
  private hueFilter: FieldHue | null = null;
  private scale = 1;
  // An old save's shared gear goes on the class picked last.
  private save = loadSave(rememberedClass() ?? 'sorceress');
  /** D2's title, menu and campfire hero select (frontend/), once loaded; null keeps the DOM class select. */
  private frontend: Frontend | null = null;
  /** The plain class select, built only when the front end isn't there. */
  private classSelect: ClassSelect | null = null;
  /** The fresh start's offer is up over the plain class select (HOR-1053). */
  private plainNoteUp = false;
  /** Export and import of the save, from Options or the plain class select; built the first time it's opened. */
  private saveTransfer: SaveTransfer | null = null;
  /** REPORT's form (HOR-510), built the first time it's opened. */
  private reportForm: ReportForm | null = null;
  /** How the run under way began, for REPORT's context. */
  private runStart: RunStart = 'fresh';
  /** The title card as each act begins; without D2's fonts the act's banner shows instead. */
  private actCard: ActCard | null = null;

  private stateNow: State = 'select';
  /**
   * What has the input: the run while 'playing', else a card, panel, menu or screen over it. Leaving the run lets go
   * of the hero's movement (Input.release), as D2 stops the hero when a panel opens: the lift of a key, finger or
   * button pressed in play may land on what opened, or never come (HOR-521, HOR-829).
   */
  private get state(): State {
    return this.stateNow;
  }
  private set state(next: State) {
    if (this.stateNow === 'playing' && next !== 'playing') this.input.release();
    // The Cow tier's hue and music wobble end with the run, by whichever way it is left: the camp draws into the same
    // scene and its frames never reach cowTrip.update (HOR-2596).
    if (outOfRun(next)) this.cowTrip.stop();
    this.stateNow = next;
  }
  /** The skill list was open last frame: it holds the run, so opening it lets go of movement too. */
  private skillsWereOpen = false;
  /** What the last frames left under a whole tick (HOR-1649, config.ts frameTicks). */
  private tickCarry = 0;
  /** The world layer's sprites drawn between ticks (interpolate.ts). */
  private readonly interpolation = new Interpolation();
  /** The run's view the last turn carried (sampleIntent): a turn says the view again only when the screen's changed. */
  private sentView: { halfW: number; halfH: number } | null = null;
  /** The turns for the ticks to come, one a tick: each tick's intents by hero slot (HOR-1656, intent.ts Turn). */
  private readonly intents: Turn[] = [];
  /**
   * The view a turn said while the act was still loading (update): the hold steps nothing and is in no log, so the view
   * waits for the first tick that steps (HOR-7086).
   */
  private heldView: { halfW: number; halfH: number } | null = null;
  /** The turn the tick in play steps on (update): what the walk up to a smith reads SHOW ITEMS from. */
  private turnNow: Intent | null = null;
  /** The act's input log while it's recorded (inputLog.ts, HOR-7086); null while nothing records. */
  private inputLog: ActRecorder | null = null;
  /**
   * An online page's run (HOR-7089, online/run.ts): its ticket, taken before anything of the run is written, and its
   * batches. Null offline, in the camp, and once the run is over.
   */
  private onlineRun: OnlineRun | null = null;
  /** A ticket taken and its run not started yet (startClass begins it): the starts it passes through don't ask again. */
  private onlineReady = false;
  /** The act's seed the server gave for the act begun last (enterAct), for its log's header. */
  private onlineActSeed: number | null = null;
  /** The waypoint's offer an online Terror run took (startTerror, HOR-7755), named in its acts' headers for its replay. */
  private onlineOffer: number | null = null;
  /** Whether runs record their acts' input logs: ?record, or the harness's (onInputLog). Solo play doesn't. */
  recordInput = DEBUG.record;
  /** Each act's log as it ends: the harness's replay (tools/harness/headless/replay.ts); online runs' batches later. */
  onInputLog: ((log: ActLog) => void) | null = null;
  /** The last logs this page recorded (sixteen), for the console (?record) and the harness's replay. */
  readonly inputLogs: ActLog[] = [];
  /** The save as the run started, which its acts' logs begin from (inputLog.ts ActStart). */
  private runStartSave: string | null = null;
  /** This run's acts logged so far (finishInputLog): a later act's log carries them (ActLog.prior). */
  private runLogs: ActLog[] = [];
  /** How the run being started starts (resumeRun's mode), for the reset it makes; null for a fresh run. */
  private startingAs: StartMode | null = null;
  /** How this run started: fresh, or resumeRun's mode (CONTINUE's 'resume', a tier's 'terror'...). */
  private runStartMode: StartMode | 'fresh' = 'fresh';
  /** A Book of Skill's pick of a tree while its tree is up (readBook): what a 'tree' command takes. */
  private treePick: ((page: number) => void) | null = null;
  /** The screens' buttons as the HUD was last handed them (HOR-7086): what a command presses, played or replayed. */
  private screenActs?: Map<ScreenName, Record<string, (...args: any[]) => unknown>>;
  /** Set by the replay runner: gates the moved-vector and stale-screen checks and collects their fault codes. */
  replayMode = false;
  readonly replayFaults: string[] = [];
  private readonly screenGuard = createScreenGuard();
  private noteReplayFault(fault: string): void {
    if (this.replayMode && !this.replayFaults.includes(fault)) this.replayFaults.push(fault);
  }
  /** The game data's hash (dataHash.ts), once worked out for a recorded run. */
  private dataHashed = '';
  /** Where the hero stood as the last tick began, and how far the drawing stands into the next tick. */
  private heroBefore: { x: number; y: number } | null = null;
  private drawAlpha = 1;
  /** A phone's lighter-start notice waiting for its moment on the run's clock (tick), and the run it's for. */
  private lighterLine: { text: string; world: World; at: number } | null = null;
  /** Whether the last frame stepped the run (tick): one that starts again after standing draws afresh. */
  private wasStepping = false;
  /** Charsi's window while it's open. */
  private trade: TradeScope | null = null;
  /** Charsi's anvil (HOR-6256): the id of the item on it, which never leaves its place; null with none. */
  private anvil: string | null = null;
  /**
   * Her Forge's page is up: the item in hand put down on her panel goes on the anvil, never sold. Read through `atForge`
   * alone: a window that shut by a way that never told the store left it up.
   */
  private forgeUp = false;
  /** An item just went on the anvil: the window shows it, a phone's tab away (HOR-6256). */
  private anvilFocus = false;
  /** A try waits for its roll (online, the server's seed: HOR-7092): the Forge window's gear holds still till it's in. */
  private forgeBusy = false;
  /** QoL suite #12: Auto-Temper's panel state, settings, progress and last completed run (Remembered for Repeat Last). */
  private autoTemper = {
    open: false,
    cfg: { targets: [] as string[], budget: 25, autoUndo: true, autoClean: false, stopAtCap: true } as AutoTemperConfig,
    progress: { running: false, tries: 0, landed: 0, misses: 0, undos: 0, cleans: 0, spent: 0 } as AutoTemperProgress,
    last: null as LastAutoTemper | null,
    step: null as 'temper' | 'undo' | 'clean' | null,
    result: null as { before: string; after: string } | null,
  };
  /** The Auto-Temper run under way, and its step timer (offline's 140ms animation; online pumps from the callback). */
  private autoTemperRun: {
    cls: ClassName;
    level: number;
    refresh: () => void;
    itemId: string;
    cfg: AutoTemperConfig;
    goalGood: number;
    justLandedOffTarget: boolean;
    targetKeys: Set<string>;
    beforeText: string;
  } | null = null;
  private autoTemperTimer = 0;
  /** The anvil item Auto-Temper last picked default targets for; a different item picks its own. */
  private autoTemperTargetsItem: string | null = null;
  /** When the Forge last settled, by class (performance.now): a run's start settles only past FORGE_RESYNC_MS after it. */
  private forgeSynced: Partial<Record<ClassName, number>> = {};
  /**
   * Where the character screen or the mercenary's panel open goes back to on its close: a Book of Skill read from either
   * reopens the hero's there (HOR-1636). Set by both: read from his panel in the camp, the stale 'playing' left the camp
   * in play with no run under it, every frame throwing (HOR-2517).
   */
  private characterReturn: 'playing' | 'town' | 'camp' = 'playing';
  /** The class whose character screen is open, and the screen drawn again (openCharacter): a swap redraws it (HOR-5670). */
  private characterOf: { cls: ClassName; redraw: () => void } | null = null;
  /** The weapon set the HUD shows (its I / II tabs and the touch toggle), as `class:set:II holds`, to draw it only as it changes. */
  private weaponSetShown = '';
  /** 'playing' with no Director was noted (strayPlay, HOR-2517): once, until a frame plays again. */
  private strayNoted = false;
  /** The character screen open is the mercenary's panel (openMerc), not the hero's. */
  private mercOpen = false;
  /** A Lam Esen's Tome being read (HOR-1636): its "+" by each attribute on the character screen take its five points. */
  private tomeRead: { cls: ClassName; item: Item; refresh: () => void } | null = null;
  /** What the last gamble in her window turned out to be (HOR-173), for the window to show. */
  private gambled: Item | null = null;
  /** The stash's tab open in her window (HOR-405); null as it opens, for openStashTab to pick. */
  private stashTab: StashPage | null = null;
  /** The class playing and the hero's animations in its equipped gear; set once a class is picked. */
  private get kit(): Kit {
    return this.hero.kit;
  }
  private set kit(kit: Kit) {
    this.hero.kit = kit;
  }
  /** The difficulty picked with the hero (Normal until a class has killed Baal); every run of it plays on it. */
  private difficulty: Difficulty = 'normal';
  private drawnLook: HeroLook = compositeLook({});
  /** The hero's look in her equipped gear, which every frame draws her in (animateHero). */
  private get heroLook() {
    return this.drawnLook;
  }
  /**
   * A new look is what she and her doubles wear at once (HeroView.worn, the Amazon's Decoy, HOR-6149, HOR-8066). It's
   * set between frames (dressHero, and keepOnly frees the old layers), so otherwise the Decoy's tick in update() drew
   * the freed layers for a frame, before render() (animateHero) caught up, and every frame while the game was paused.
   */
  private set heroLook(look: HeroLook) {
    this.drawnLook = look;
    const sprite = this.world?.player?.sprite;
    if (sprite) sprite.worn = look;
    // Her Decoys standing dressed in it now too, before the old look's layers are freed (HOR-8066).
    redressDoubles(this.world);
  }
  /** Bumped on every gear change, so only the latest look replaces the hero's. */
  private lookVersion = 0;
  /** A Hardcore hero has died (HOR-3537): the camp loads the class's look again, undressed, as her next hero's. */
  private redress = false;
  /** Seconds since the hero's last cast animation ended. */
  private castRest = Infinity;
  /** The page's first muted run has said so (tellMuted). */
  private mutedTold = false;
  /** The animation the kick under way plays (kick.ts), while it's the hero's action. */
  private kickAction: Player['action'] = null;
  /** Seconds since the hero fell, for the death animation; null while alive. */
  private deathTime: number | null = null;
  /** What killed the hero last (deathCause.ts, HOR-963): the death screen's cause, and the REPORT's. */
  private lastDeath: DeathCause | null = null;
  /** A Terror tier's time limit as the run plays it (tierClock.ts, HOR-3409): made again with each run. */
  private tierClock = new TierClock();
  /** Tools of the Trade (HOR-8111): the next tier run is the craft's (startCraft), its pick's screen, its lava pools drawn. */
  private crafting = false;
  private craftPicks = new CraftPicks();
  private pools: PoolView | null = null;
  /**
   * When the old leaderboard's next tier checkpoint was due (HOR-5971): none goes since HOR-7493 (offline has no
   * leaderboard). Still reset as a tier starts, whose code is left as it is; nothing reads it.
   */
  protected nextCheck: number | null = null;
  private world!: World;
  private director!: Director;
  private get build(): Build {
    return this.hero.build;
  }
  private set build(build: Build) {
    this.hero.build = build;
  }
  /** World time the build first filled (HOR-117's pacing measure, for the run harness), or null. */
  buildFullAt: number | null = null;
  private get xp() {
    return this.hero.xp;
  }
  private set xp(xp: number) {
    this.hero.xp = xp;
  }
  private get level() {
    return this.hero.level;
  }
  private set level(level: number) {
    this.hero.level = level;
  }
  /**
   * The run's hero's worn gear as its stats have it on, what of it works at her level (HOR-451): refreshGear swaps them
   * when what she wears changes, or a level-up reaches an item's Required Level.
   */
  private gearOn: Equipped = {};
  /**
   * The totals gearOn and charmsOn gave her when refreshGear last put them on (HOR-6221), what it takes off next: a jewel
   * socketed into worn gear changes the item in place, so totals worked out again from it would take off what never
   * went on. Set with gearOn as a hero is made (makePlayer put the same totals on), and by every refreshGear.
   */
  private gearOnTotals: StatTotals | null = null;
  /** What gearOn's items held in their sockets as refreshGear last put them on (socketsWorn, HOR-6221). */
  private gearOnSockets = '';
  /** The run's hero's charms as her stats have them on (HOR-1367): her Charms window's that count, which refreshGear swaps too. */
  private charmsOn: Item[] = [];
  /** The Hirelings part (HOR-1679): the mercenaries' rows, names and panel art; null until read, or without it. */
  private hirelings: HirelingsManifest | null = null;
  /** The blue globe's numbers (HOR-540), worked out again only when the gear on, the level or the Energy changes. */
  private manaShown = { gear: null as Equipped | null, charms: null as Item[] | null, level: 0, energy: 0, lent: 0, max: 0, fcr: 0, fuel: { max: 0, base: 0, percent: 0, regen: 0, leech: 0, afterKill: 0 } };
  /** What Terror's Vitality (keepVitality, HOR-5902) last read: her gear, charms, level, points and the run's Terror. */
  private vitalityShown = { player: null as Player | null, gear: null as Equipped | null, charms: null as Item[] | null, level: 0, points: -1, terror: false };
  private get pendingLevelUps() {
    return this.hero.pendingLevelUps;
  }
  private set pendingLevelUps(n: number) {
    this.hero.pendingLevelUps = n;
  }
  /**
   * A kept hero's re-draft picks no slot could take (HOR-1335, redraftKept): they wait on her, carried in the run's
   * counters as `redraft` (a saved run, the next hero kept), and come as level-ups once the next difficulty's slots open
   * (enterNextDifficulty).
   */
  private redraftOwed = 0;
  /**
   * The run counts for no quest of Cain's (HOR-1633, quests.ts cleanPage): it began on a page that doesn't count, or
   * from a run or kept hero that did (resume.ts RunCounters.tainted).
   */
  private tainted = false;
  /** Dev only: the balance harness's runs count for Cain's quests all the same (?counts, harnessHand.ts, HOR-2215). */
  private harnessCounts = import.meta.env.DEV && DEBUG.counts;
  /** Chests picked up and not yet opened: true for an act boss's, the only ones that roll 3 or 5 level-ups. */
  private get pendingChests() {
    return this.hero.pendingChests;
  }
  private set pendingChests(chests: boolean[]) {
    this.hero.pendingChests = chests;
  }
  private moving = false;
  private lastInventoryFull: { world: World; at: number } | null = null;
  /** The belt's keys rest a moment as the level-up's cards close (HOR-3640). */
  private cardsRest = new CardsRest();
  /** AUTO SELL's sales of a burst, said as one line (HOR-1265). */
  private sales = new SaleTally();
  /** The act's monster art, missiles and sounds; it outlives runs, so a restart doesn't reload Act I. */
  private bank: MonsterBank;
  /** The playing class's missiles and summons, skill by skill (HOR-128). */
  private classArt: ClassArtBank;
  /** Who the monster bar showed last frame: it stays on an elite while that's in view. */
  private barTarget: Enemy | null = null;
  /** The death or victory screen has ended the run; the next run (reset) starts a new one. */
  private runOver = false;
  private loadingShown = false;
  /**
   * The act boss is down and the act is emptying (HOR-132): when it fell (world time) and where, the portal once it
   * opens, and the last countdown second the banner showed.
   */
  private clearing: {
    at: number;
    x: number;
    y: number;
    portal: Portal | null;
    portalAt: number;
    told: number;
    timeUp?: boolean;
    /** The act's smith beside the portal once it opens (HOR-489), and her walking up. */
    smith?: SmithView;
    walkUp?: SmithWalkUp;
    /** The stash chest beside a Siege act boss's portals (HOR-8700, stashChest.ts), Softcore's, and walking up to it. */
    chest?: StashChestView;
    chestWalkUp?: SmithWalkUp;
    /** Tyrael by the portal after Baal, Larzuk across it (HOR-3375), with all ten Worldstone Shards (HOR-3194, tyrael.ts), and walking up to him. */
    tyrael?: TyraelView;
    tyraelWalkUp?: SmithWalkUp;
    /** The Siege's (HOR-8155): the three red portals rolled at the boss's fall. */
    siege?: SiegeDoor[];
    /**
     * An endgame level's end (HOR-8286): the blue portal and its red ones once open (exitPortals.ts), and where each
     * leads, by its index (0 the blue one home): The Siege's red ones its doors, the Pit's the next tier and its replay,
     * Tools of the Trade's another craft.
     */
    exits?: ExitPortalsView | null;
    ways?: ExitWay[];
    /** Each portal's waypoint row where it starts one (a Pit tier's "Terror N+1", HOR-9240), in `ways`' order. */
    rows?: (number | undefined)[];
  } | null = null;
  /** The Secret Cow Level (HOR-215, cowLevel.ts): Wirt's Leg where Griswold falls. */
  private griswold: Griswold | null = null;
  /** The Cow tier's trip (HOR-551): the farm's colours, the music's wobble, the moos. */
  private cowTrip = new CowTrip((hue) => this.paintHue(hue), setMusicRate);
  /**
   * The cow portal where Griswold fell (HOR-375): open once a hero carrying Wirt's Leg slays him, until she walks in or
   * Act I's boss falls. When it opened (world time).
   */
  private cowPortal: { portal: Portal; at: number } | null = null;
  /**
   * The Search for Cain's part of the run (HOR-1634, cainSearchView.ts): the Tree, the Cairn Stones and their portal in
   * Act I, the gibbet and Cain in Tristram. One an Act I (startSearch).
   */
  private search: SearchScene | null = null;
  /** Where the cow portal stood while the hero is in Tristram (HOR-1634): it opens again as she comes back. */
  private parkedCowPortal: { x: number; y: number } | null = null;
  /** A click on the gibbet (HOR-1634): she walks to its feet, where walking into it drops it open. */
  private searchGoal: { x: number; y: number } | null = null;
  /** A click or tap on a red portal (HOR-3782): she walks to its foot and goes through, as D2's portal clicked. */
  private portalGoal: { x: number; y: number } | null = null;
  /** How to go through a red portal has been said this session (HOR-4616). */
  private portalHinted = false;
  /**
   * A click on one of the camp's people, the stash chest or the leaderboard's book (camp.ts CAMP_ROLES): she walks to its
   * feet, as the pad's interact does, not to the point clicked, which on a person's upper body stands three subtiles and
   * more off them across the floor, past where she'd talk (TALK_REACH). Only a way that passed the feet near enough
   * talked: the Dark Wanderer, with the bridge's parapet at his back, never (HOR-3538), and Deckard Cain clicked on his
   * chest from behind him took a player four tries, the hero running up to the point and stopping there (HOR-8030).
   */
  private campGoal: { x: number; y: number } | null = null;
  /**
   * Tristram laid as D2's own map (HOR-2032, tristramView.ts) while the hero is there: its art, its walls (World.walls),
   * and where she last stood clear of them.
   */
  private tristramMap: TristramView | null = null;
  private tristramClear = { x: 0, y: 0 };
  /** Whether a click in a run is getting her anywhere (camp.ts Headway): past Tristram's walls, or round a prop (HOR-2592). */
  private readonly walkHeadway = new Headway();
  /** What steered her by hand this frame (steer), and what came of it, for COPY DIAGNOSTICS (steerWatch.ts, HOR-4307). */
  private steeredBy: SteerSource | null = null;
  private readonly steerWatch = new SteerWatch();
  /** The held skill the pad has picked to rest (HOR-511), and until when its frame shows on the strip. */
  private padPicked: { id: SkillId; until: number } | null = null;
  /**
   * The run went on past Baal into this difficulty (HOR-375): the world time it began at, which its best time counts
   * from, kept apart from a fresh run's (meta.ts continuedBest). Null in a run that started on its difficulty.
   */
  private continuedAt: number | null = null;
  /** The camp's leaderboard (HOR-2716), made as its book is first opened. */
  private leaderboard: LeaderboardScreen | null = null;
  /**
   * The run's last boss has fallen (HOR-965, win.ts): Baal or a Terror tier's, when (world time, where the run's clock
   * stops) and what the win left for his screen through the portal. Null before, and again as the run goes on past Baal.
   */
  private won: Won | null = null;
  /**
   * Level-ups owed to a continued run's new slots, each a card of new skills or of new passives (rollChoices fill), and
   * a fresh run's first pick (`first`, HOR-420).
   */
  private get slotPicks() {
    return this.hero.slotPicks;
  }
  private set slotPicks(picks: Fill[]) {
    this.hero.slotPicks = picks;
  }
  /** Where the run's last journey through the loading screen led (travel), for the harness. */
  travelling: 'act' | 'farm' | 'back' | 'difficulty' | 'tristram' = 'act';
  /**
   * Walking up to the act's smith opens her window (HOR-489). The balance harness's driver turns it off, so its runs
   * never stop to trade (tools/harness/driver.ts).
   */
  walkUpTrade = true;
  /** Baal has fallen and the run's three ways on are up (HOR-375), for the harness to pick one. */
  afterBaal: { next: Difficulty | null; continue: () => void; end: () => void } | null = null;
  /** The black between acts, over the run and under the loading screen. */
  private veil = new Veil();
  /** Bumped by every new run, so a journey between acts still under way belongs to the run it started in. */
  private runId = 0;
  /** A new build the desktop app has downloaded, for the run's notices once it's in play (not under a panel). */
  private updateNotice: string | null = null;
  /** A fresh Nightmare or Hell run's line on why its hero is level 1 (HOR-532), for its notices once it's in play. */
  private freshStartNotice: string | null = null;
  /**
   * D2's lines for a Stone of Jordan sold (HOR-406, sojLines), held while a trade window hides the HUD: shown, with
   * Diablo's roar when they call him, as it closes onto the camp or the run (tick).
   */
  private heldSojLines: string[] | null = null;
  /** Dev builds only: told as each act after the first begins, out of the loading screen (checkpoint.ts). */
  private actStarted: (() => void) | null = null;
  /** The display is gone (display.ts, HOR-197): the run holds until it's back, rather than play on unseen. */
  private displayHeld = false;
  /** The run the lost display holds with no menu over it, until it's back (display.ts DisplayHold, HOR-900). */
  private displayHold = new DisplayHold();
  /**
   * The frame's systems, each failing alone (HOR-1250), and the frame's own errors, each told once (HOR-197); after a few
   * seconds of failing frames, the player is pointed to SAVE AND EXIT and REPORT.
   */
  private frameGuard = new FrameGuard();
  /**
   * Whether this page's way between runs is the Rogue Encampment (HOR-1129, camp.ts campChosen) rather than the
   * campfire: PLAY and every run's end lead there. Offline only with D2's front end; an online page's camp opens
   * without it too (HOR-8196): it's where online play starts its runs, and its waypoint is the HUD's own panel.
   */
  private campOn = campWay();
  /**
   * The camp while the hero stands in it (or in a window over it): its view, the waypoint's walk-up (camp.ts), and whom
   * she was sent to talk to (HOR-1130: a person's id, or 'stash'), as D2 walks a hero to an NPC clicked on. Null in a
   * run, the menus and the campfire.
   */
  private camp: {
    view: CampView;
    art: CampArt;
    waypoint: WaypointWalkUp;
    talkTo: string | null;
    /** Whether she's getting nearer to where she was sent (HOR-1393). */
    headway: Headway;
    /**
     * Her way round its walls, its people and the heroes by its bonfire to where a click sends her (HOR-2385), as
     * Tristram's (HOR-2032): D2's click paths. Laid again as the heroes come to stand (campWalls).
     */
    walls: { of: number; map: MapWalls } | null;
    /** The other classes' heroes round the bonfire (HOR-1132), as their idles come in; a click on one plays as her. */
    heroes: CampHero[];
    /** The restart's glow on each of them who earned it (HOR-4646), as the played hero's (renderGlow). */
    glows: Map<CampHero, RidingOverlay>;
    /** Deckard Cain has said "Stay a while and listen" this stay (HOR-1635): after it, his greeting. */
    cainSpoke: boolean;
    /** The world time the line naming the way out last showed (HOR-1290, HOR-2778: campHint.ts campHintAgain). */
    hintAt: number;
  } | null = null;
  /** Quests whose rewards Cain has just handed over (HOR-1637): their icons play D2's completing as the log next opens. */
  private questsHanded = new Set<QuestId>();
  /** The last quest-complete chime: its line's key and the run's time, so one quest done on three tiers at once chimes once (HOR-8027). */
  private questChimed: { key: string; at: number | null } | null = null;
  /**
   * A change of hero round the camp's bonfire under way (HOR-1223, swapHero), from the click till the fade has lifted:
   * the camp holds still for it, nothing else opens, and no other swap starts.
   */
  private swapping = false;
  /** The names Kashya offers each class's new hires under (HOR-1680), by `<class>/<type>`: rolled once, anew after each run. */
  private hireNames = new Map<string, number>();
  /** Blood Raven has fallen this run (HOR-1680): noted once, for the class's free first Rogue. */
  private ravenFell = false;
  /** The camp's camera gliding onto a hero swapped in (HOR-1223): where it looked before, and since when (ms). */
  private campGlide: { from: CampEye; start: number } | null = null;
  /** Where the camp's camera looked last frame (render). */
  private campSeen: CampEye | null = null;
  /** The camp's standing heroes' idles (HOR-1132) by class and gear, for one stay: let go as the camp goes. */
  private campLooks = new Map<string, Promise<HeroLook | null>>();
  /** Whether the lights were on before the camp's daylight turned them off (D2's town has no light radius). */
  /** A saved run is being started over (HOR-314): the new run it begins with doesn't clear it from the save. */
  private resuming = false;
  /**
   * The treasure thief (HOR-2552, thief.ts): whether the run's roll is made (a resumed run's came with it, setRun), his
   * chase while he runs, and the arrows at the screen's edge to him and his portal.
   */
  private thiefRolled = false;
  /** Whether this run has decided on Krampus yet (HOR-9088, rollKrampus): once, as it first plays. */
  private krampusRolled = false;
  private thiefChase: ThiefChase | null = null;
  private thiefArrows = new ThiefArrows();
  /** The arrow at the screen's edge to the camp's waypoint till it's first taken (HOR-3760, campCue.ts). */
  private waypointArrow = new Graphics();
  /** The act's Worldstone Shard (HOR-3194, shardView.ts): one scene a page, each act planning its own. */
  private shards = new ShardScene(this.shardHost());
  /** Tyrael's wings on the hero, once they're the save's and she wears them (HOR-3194, wings.ts). */
  private heroWings = new HeroWings();
  private wingsAt = 0;
  /** Their picture for the character screen's button (wings.ts wingsPicture), once fetched. */
  private wingsPicture: Awaited<ReturnType<typeof wingsPicture>> = null;
  /** Whose run is played (HOR-2240): the class's hero's, or a retired copy's playing out her saved run (HOR-2275). */
  private whose: Whose = 'hero';
  /** Keeps the hero's saved run in step with the run (runSave.ts, HOR-314). */
  private runSaver = new RunSaver(() => this.save, this.runHost());
  /** Saved runs that failed to start on this page (resumeRun), each its own note. */
  private resumeFailures = 0;
  /** The run's gold and what of it is banked already, as the page was hidden (runSave.ts, HOR-322). */
  private purse = new RunGold();
  /** What the screen shows of it going into the bank (HOR-411): the HUD's counting down, Charsi's gold box's up. */
  private deposits = new Deposits();

  /**
   * D2's front end on the title's assets alone (assets.ts loadFrontAssets), its title up unless ?class= goes straight
   * into a run: main.ts opens it before the run's assets are in (HOR-196), so the title doesn't wait for MBs it
   * doesn't show. Whatever is picked in the menus meanwhile waits for the game, which `attach` hands over.
   */
  static async openFrontend({ ui, audio }: FrontAssets): Promise<EarlyFrontend> {
    // The front end adds its own sounds and music to the manifest: it has to be in first.
    initAudio(audio);
    // The desktop app's update line in the corner (HOR-396), from the title on: the updater looks as the app opens.
    if (ui) mountUpdateStatus(ui);
    let attach!: (game: Game) => void;
    const ready = new Promise<Game>((resolve) => (attach = resolve));
    let game: Game | null = null;
    void ready.then((g) => (game = g));
    let offerAnswered = false;
    /** The stored save the LOOT FILTER read before the game was in (HOR-1641). */
    let stored: Save | null = null;
    const later =
      <A extends unknown[]>(action: (g: Game, ...args: A) => void) =>
      (...args: A) =>
        void ready.then((g) => action(g, ...args));
    const loaded = await Frontend.load(ui, {
      // On Nightmare or Hell, the hero who beat the difficulty below if the class has her (HOR-465).
      play: later((g, kit, difficulty) => void g.startRun(kit, difficulty)),
      snapshotLevel: (cls, difficulty) => (heroStart(game?.save ?? loadSave(cls), cls, difficulty) ? (keptHero(game?.save ?? loadSave(cls), cls)?.run.level ?? null) : null),
      // The Terror tiers (HOR-558): what the campfire shows of them, and an offer taken.
      terror: (cls) => terrorView(game?.save ?? loadSave(cls), cls),
      // D2's title the class has earned (HOR-687).
      title: (cls) => titleLine(game?.save ?? loadSave(cls), cls),
      // Akara's Start over (HOR-2601): as her menu offers it (openAkara), a kept hero above level 1.
      startsOver: (cls) => {
        const save = game?.save ?? loadSave(cls);
        return !!keptHero(save, cls) && !!campSelf(save, cls);
      },
      startTerror: later((g, kit, offer) => void g.startTerror(kit, offer)),
      // A hero's saved run (HOR-314): what the campfire says of it, and CONTINUE.
      saved: (cls) => savedRunView(savedRun(game?.save ?? loadSave(cls), cls)),
      resume: later((g, kit) => void g.continueRun(kit)),
      // The save's own, read again while the game isn't in yet (the campfire's OK can come first on a slow line).
      difficulties: (cls) => unlockedDifficulties(game?.save ?? loadSave(cls), cls),
      // The campfire's INVENTORY: the lit hero's gear, Charsi's gear for that class and her upgrades, the account's
      // (HOR-129), which the main menu's CHARSI'S WARES opened until HOR-497; back to the campfire, on the inventory.
      gear: later((g, cls, back) =>
        g.openTown({
          cls,
          upgrades: true,
          back: () => {
            g.state = 'select';
            back();
          },
          leaveLabel: 'Campfire (Enter)',
          startOn: 'inventory',
        }),
      ),
      saves: later((g) => g.transferSave()),
      // Safari's reminder to export the save (HOR-1255): the game's save once it's in, else the stored one.
      exportDue: () => exportDue(game?.save ?? loadSave(rememberedClass() ?? 'sorceress')),
      // The LOOT FILTER (HOR-1641): the game's save once it's in, else the stored one, as the fresh start's offer, read
      // once: its panel reads the lines every frame it draws. Set over a run, the floor is looked at again.
      lootFilter: {
        get: () => (game?.save ?? (stored ??= loadSave(rememberedClass() ?? 'sorceress'))).lootFilter ?? {},
        set: (filter) => {
          const save = game?.save ?? (stored ??= loadSave(rememberedClass() ?? 'sorceress'));
          // An action (HOR-7088, saveActions.ts lootFilter): on the game's save or the stored one, as it stands here;
          // online, through the sync to the server.
          // With the game in, its command door (HOR-7689): in a run it's logged, so the run's replay sets the same filter
          // where she did, and keeps or sells the floor's gear as she did.
          // As little as says the change (HOR-9443, lootFilter.ts lootCommand): a screen holding the run piles its commands
          // into one turn, and the whole filter each time came to more than a batch carries.
          if (game) {
            const [call, ...args] = lootCommand(game.save.lootFilter ?? {}, filter);
            return void game.command(call, ...args);
          }
          const online = onlineHere();
          if (online) online.sync.act({ kind: 'lootFilter', filter });
          else if (commit(save, { kind: 'lootFilter', filter, seed: newActionSeed() }).ok) writeSave(save);
        },
      },
      // The fresh start's offer (HOR-1053): the game's save once it's in, else the stored one, read again. Answered once
      // on this page is enough, though the save can't be kept (storage off).
      // Never on an online page (HOR-7547): the wipe is offline play's alone, and online's way out is DELETE ACCOUNT.
      freshStart: {
        // Never for a save with D2R's Warlock on a game without the Warlock (HOR-4429): it isn't wiped there.
        due: () => !onlineHere() && !offerAnswered && freshStartDue(game?.save ?? loadSave(rememberedClass() ?? 'sorceress')) && !warlockKept(),
        no: () => {
          offerAnswered = true;
          const save = game?.save ?? loadSave(rememberedClass() ?? 'sorceress');
          freshStartDeclined(save);
          writeSave(save);
        },
        yes: () => {
          offerAnswered = true;
          if (onlineHere()) return;
          startFresh(game?.save);
        },
      },
      report: later((g) => g.openReport()),
      // PLAY into the Rogue Encampment (HOR-1129), on a page that goes through it; else the campfire.
      camp: () => {
        if (game ? !game.campOn : !campWay()) return false;
        void ready.then((g) => g.enterCamp());
        return true;
      },
      // A save that couldn't be read and was kept aside, or a saved run that failed to start (HOR-591).
      saveNote: () => takeSaveNote(),
      // PLAY ONLINE (HOR-7088), where this build has a server, until online play is over (HOR-9749).
      ...(onlineApi() && onlineOffered() && { online: onlineActions() }),
    });
    const frontend = loaded instanceof Frontend ? loaded : null;
    // The plain class select stands in (HOR-2524): why, for REPORT.
    const plain = loaded instanceof Frontend ? null : loaded.missing;
    if (plain) noteError('menus', `D2's menus didn't load, the plain class select stands in: ${plain}`);
    // A reload out of a lost display goes back into the hero's saved run, past the title, as ?class= goes into a new one.
    const reloaded = takeContinueAfterReload();
    const continuing = reloaded && savedRun(loadSave(reloaded.id), reloaded.id) ? reloaded : null;
    // A switch of save goes back into the camp, the other mode's, past the title (HOR-3532).
    const camp = takeCampAfterReload() && !continuing && !!frontend && campWay();
    if (frontend && !(DEBUG.cls && kitFor(DEBUG.cls)) && !continuing && !camp) await frontend.title();
    return { frontend, plain, attach, continuing, camp };
  }

  /**
   * An online page's (HOR-7088, online/page.ts): what the sync tells the game. A copy made the server's again redraws
   * whatever is open; an action that waited redraws it too; trouble is said, a newer build's as D2's popup asking a
   * reload, a session gone by going back to offline play.
   */
  private onlineHooks() {
    const page = onlineHere();
    if (!page) return;
    setWsRunActionEnv(() => this.actionEnv());
    page.hooks.reset = (why) => this.through(() => {
      diagnostics.note('warn', `online: the save loaded again from the server (${why})`);
      this.forgeReset(page.sync.rolling);
      // A Collect that waited, refused (HOR-8759): said, and a refused run's item marked so.
      if (this.craftCollecting) this.craftCollectRefused(why);
      // A move refused because a run is under way on another device or tab (HOR-9011): the copy put back says why, or the
      // move just comes undone a few seconds after it was made. One banner, however many moves are refused.
      if (why === 'run_open') this.hud.banner(CAMP_RUN_ELSEWHERE, 'normal', { key: 'online-run-open', ms: RUN_ELSEWHERE_MS });
      // The run's end landed (run.ts finished): where The Smith fell, the item is the hero's to claim now (HOR-9025).
      if (why === 'run') this.craftEndLanded();
      this.onlineRedraw();
    });
    page.hooks.changed = () => this.through(() => this.onlineRedraw());
    // A roll's wait over (HOR-8421): marked in the run's log where it ended, before what follows from it, so its replay
    // takes nothing meanwhile either. Outside a run's log, nothing (logCommand).
    page.hooks.settled = () => this.through(() => this.seedSettled());
    page.hooks.trouble = (why, line, notice) => {
      // Signed out or banned while playing: back to offline play, whose main menu says why (HOR-7092).
      if (why === 'signedOut' || why === 'banned') return leaveOnline(false, why);
      // What the shut answer says of it, an update's times among it (HOR-7716), heard first.
      if (why === 'closed' && notice) this.onlineNotice(notice);
      // A Forge try still out: the anvil says why (forgeTrouble).
      if (this.forgeWaiting) this.forgeTrouble({ text: why === 'offline' ? CAMP_UNREACHABLE : why === 'full' ? CAMP_FULL.title : why === 'closed' ? (this.notices.updating ? UPDATING_TITLE : CLOSED.title) : OLD.title, color: 'red' }, page.sync.rolling);
      // What's happening, a banner; what the camp can't go on without, D2's popup (the design, moments 31-34).
      if (why === 'offline') return this.hud.banner(CAMP_UNREACHABLE, 'normal', { key: 'online-offline' });
      this.onlineStop(why, line);
    };
    // Online play's notice (HOR-7716): asked now and about once a minute while no run plays (a run hears it in its
    // batches), so the camp and the menus hear an update coming, the shut and online open again without an action of
    // their own refused.
    const ask = async () => {
      if (page.run) return;
      const answer = await page.client.notice();
      if (answer.status === 200 && !page.run) this.onlineNotice(readNotice(answer.body));
    };
    // The update's countdown at the top of every screen, from its announcement until online opens again (HOR-9147).
    this.updateCountdown ??= new UpdateCountdown(
      () => this.ui,
      (local) => this.notices.countdown(local),
    );
    void ask();
    this.noticeWatch ??= setInterval(() => void ask(), NOTICE_EVERY_MS);
    // The page opened on a newer build's save (sync.ts newerSave, HOR-7766): A NEW BUILD IS OUT, with its RELOAD.
    if (page.sync.newer) this.onlineStop('build');
  }

  /** What this page heard of online play's notice (HOR-7716, notice.ts), and what of it is still to say. */
  private notices = new NoticeBoard();
  private noticeWatch: ReturnType<typeof setInterval> | null = null;
  /** The update's countdown line (updateCountdown.ts, HOR-9147): an online page's alone. */
  private updateCountdown: UpdateCountdown | null = null;

  /**
   * Online play's notice heard (HOR-7716): an update's warning at 10, 5 and 1 minutes, a banner in the camp and in a
   * run; the shut, a banner once in a run (it plays on and is kept) or D2's popup over the camp; and online open again,
   * which drops a shut's popup still waiting and, after an update, says so once with the reload for the new version.
   */
  private onlineNotice(notice: OnlineNotice | null) {
    // A warning in the warning's yellow, held its whole time over a busy run's loot and elites (notices.ts hold: on the
    // beta, 12 Nov, one in a run was cut to a moment by the banners after it), said once wherever it's heard: under a
    // menu, where the HUD's banners don't show, the countdown line says it (HOR-9147).
    for (const event of this.notices.heard(notice, Date.now())) {
      if (event.kind === 'warn') this.hud.banner(updateIn(event.minutes), 'rare', ONLINE_UPDATE_BANNER);
      else if (event.kind === 'shut') {
        if (this.onlineRun) this.hud.banner(RUN_UPDATING, 'normal', ONLINE_UPDATE_BANNER);
        else this.onlineStop('closed', notice?.line);
      } else {
        // A shut's popup still waiting would send her to the main menu from an open server (the stale CLOSED popup).
        this.onlineNotes = this.onlineNotes.filter((n) => n.ways.key !== 'online-closed');
        if (event.update) this.onlineBack();
      }
    }
    this.updateCountdown?.refresh();
  }

  /** When online play is back, as the update said, in the player's clock ("21:15"), or null. */
  private onlineBackAt(): string | null {
    const back = this.notices.backAt();
    return back === null ? null : clockText(back);
  }

  /**
   * Online open again after an update (HOR-7716), said once: a banner in a run (the reload waits for the camp), D2's
   * popup over the camp with RELOAD (the desktop app's RESTART TO UPDATE once its updater has the build).
   */
  private onlineBack() {
    if (this.onlineRun) return this.hud.banner(ONLINE_BACK, 'normal', ONLINE_UPDATE_BANNER);
    if (!IN_APP) return this.onlineSay({ title: BACK_TITLE, text: ONLINE_BACK }, { ok: () => leaveOnPurpose(() => location.reload()), okLabel: 'RELOAD', cancel: 'CANCEL', key: 'online-back' });
    this.onlineSay({ title: BACK_TITLE, text: ONLINE_BACK_APP }, updates.ready ? { ok: () => updates.restart(), okLabel: 'RESTART TO UPDATE', cancel: 'CANCEL', key: 'online-back' } : { key: 'online-back' });
  }

  /** Back to the main menu from the camp: what a full or shut server's popup does on OK. */
  private onlineToMenu() {
    this.hud.hidePause();
    this.leaveCamp();
    document.body.classList.add('no-run');
    this.toMainMenu();
  }

  /** A shut answer (503 `closed`) to a call of the game's own: what it says heard (HOR-7716), then D2's popup. */
  private onlineShutAnswer(body: object, line?: OwnerLine) {
    this.onlineNotice(readNotice(body, Date.now(), true));
    this.onlineStop('closed', line);
  }

  /**
   * The server full, shut or newer while this page plays online (HOR-7092, moments 32-34): D2's popup over the camp,
   * since it can do nothing till it's dealt with. OK goes to the main menu (full, shut); RELOAD reloads (newer; the
   * desktop app's RESTART TO UPDATE once its updater has the build). Mid-run it waits for the camp: a run keeps its
   * place, and plays to its end on its own build.
   */
  private onlineStop(why: 'build' | 'closed' | 'full', line?: OwnerLine) {
    // Shut for an online update (HOR-7716): when it's back, in the player's clock.
    const closed = () => (this.notices.updating ? campUpdating(this.onlineBackAt(), ownerLine(line, serverLanguage())) : campClosed(ownerLine(line, serverLanguage())));
    const note = why === 'full' ? CAMP_FULL : why === 'closed' ? closed() : IN_APP ? CAMP_OLD_APP : CAMP_OLD;
    if (why !== 'build') return this.onlineSay(note, { ok: () => this.onlineToMenu(), key: `online-${why}` });
    if (!IN_APP) return this.onlineSay(note, { ok: () => leaveOnPurpose(() => location.reload()), okLabel: 'RELOAD', key: 'online-build' });
    this.onlineSay(note, updates.ready ? { ok: () => updates.restart(), okLabel: 'RESTART TO UPDATE', cancel: 'CANCEL', key: 'online-build' } : { key: 'online-build' });
  }

  /** What online play has to say in D2's popup (HOR-7092): over the camp, or kept for it while a run plays. */
  private onlineNotes: { note: Popup; ways: OnlineWays }[] = [];
  /** A popup of online play's is up over the camp. */
  private onlinePopupUp = false;

  /**
   * `note` in D2's popup over the camp, now if she's in it and nothing else is up, else as she next stands in it; one of
   * each `key` waiting at once. Its OK (`ok`, `okLabel`) closes it; `cancel` puts a safe way first, Enter's and Esc's.
   */
  private onlineSay(note: Popup, ways: OnlineWays = {}) {
    if (ways.key && this.onlineNotes.some((n) => n.ways.key === ways.key)) return;
    this.onlineNotes.push({ note, ways });
    this.onlineNext();
  }

  /** The next popup online play has waiting, once she stands in the camp with nothing over it. */
  private onlineNext() {
    if (this.onlinePopupUp || this.state !== 'camp' || !this.camp || this.frontend?.open) return;
    const next = this.onlineNotes.shift();
    if (!next) return;
    if (!this.frontend) return void this.hud.banner(next.note.text, 'normal', { key: next.ways.key ?? 'online-note' });
    // The camp stays the camp under it (a tool waiting for the camp finds it so): the front end takes the pointer, and
    // while it's up the camp holds her still and takes no key of its own (updateCamp, the keys).
    this.onlinePopupUp = true;
    const done = (then?: () => void) => () => {
      this.onlinePopupUp = false;
      then?.();
      this.onlineNext();
    };
    const { ways } = next;
    this.frontend.popup(next.note, done(ways.ok), ways.cancel ? { label: ways.cancel, press: done(ways.no) } : undefined, ways.okLabel);
  }

  /**
   * What's open drawn again from the save: the character screen, the trade window standing open ('town'), or Tools of
   * the Trade's pick (redrawCraftPick). Never one that isn't (HOR-8953): drawn from a trade scope left over, it opened
   * Charsi's window at a Pit tier's exits or mid-act on the page alone, as a server's answer came in, with no logged
   * command; its replay never had it, and the Esc on it (`gear release`) refused the honest run.
   */
  private onlineRedraw() {
    if (this.state === 'character' && this.characterOf) return this.characterOf.redraw();
    if (this.state === 'town' && this.trade) return this.showTown();
    if (this.state === 'levelUp') this.redrawCraftPick();
  }

  /**
   * Tools of the Trade's pick, standing open, drawn again from the save's craft (HOR-8872): the server's save put back
   * over the copy (a step refused, or the copy stale: sync.ts replace) holds the craft as the server keeps it, and the
   * screen showed the copy's cards still. The next press took a card of a deal the player never saw, and the box an item
   * that would never be made: Charsi handed over one with other lines than it showed. A craft the save no longer holds
   * mid-pick (none, or done) is left as it stands; its next press is refused as before.
   */
  private redrawCraftPick() {
    if (!this.world?.craft || !this.craftPicks.open) return;
    const record = craftRecord(this.save, this.kit.id);
    const state = record && craftOf(this.kit.id, record);
    if (state && !craftDone(state)) this.openCraftPick();
  }

  /** The world's resolution, capped for the window and stepped with the frame rate (renderScale.ts, HOR-218). */
  readonly renderScale: RenderScale | null;

  constructor(app: Application, assets: D2Assets, early: EarlyFrontend, renderScale: RenderScale | null = null) {
    stripDebugHandles(globalThis as unknown as Record<string, unknown>, !import.meta.env.DEV);
    // Lights move with their sources as the drawing places them between ticks (HOR-7085, interpolate.ts).
    useDrawnShift((sprite) => this.interpolation.shiftOf(sprite));
    // Each guard failure counted for the online run's batches (HOR-8129, run.ts noteGuardFail): the owner's view alone.
    this.frameGuard.onFail = (where) => this.onlineRun?.noteGuardFail?.(where);
    this.app = app;
    this.renderScale = renderScale;
    // A run the page never came back to (a closed tab, a crash) has Charsi's restock now, before her window can open
    // (HOR-324). This page holds the save alone (oneTab.ts): no other tab's run is under way. Not an online page's
    // (HOR-7601): its save changes by the server's actions alone, and the server restocks for a run as it ends, so a
    // restock here made the copy differ from the server's save (another device's run under way, or a run's end).
    if (!onlineHere()) restockLeft(this.save);
    // A tier run still under way waits for CONTINUE, or with nothing saved costs nothing (HOR-2242, terror.ts settleTiers).
    if (settleTiers(this.save)) writeSave(this.save);
    // Its Stones of Jordan go on the chase ledger as finds, once a save (HOR-406, clone.ts): the old leaderboard's, so
    // not an online page's, whose save is the server's and changes by its actions alone. Marked there, the copy was never
    // the server's save: every page's first ticket was answered `differs` and its first camp move's hash loaded the save
    // again over it (HOR-7457).
    if (!onlineHere() && startSojLedger(this.save)) writeSave(this.save);
    // An online page (HOR-7088) never calls the old leaderboard: its heroes are the server's, and rank only by its boards.
    else this.onlineHooks();
    // ?hireall (dev builds only): every mercenary open at Kashya, with the gold to try each (HOR-1686's review build).
    if (import.meta.env.DEV && DEBUG.hireAll && debugHireAll(this.save)) writeSave(this.save);
    // ?shards=N (dev builds only, HOR-3194): the save's Worldstone Shards found, 0-10, for trying the quest's steps.
    if (import.meta.env.DEV && DEBUG.shards !== null) {
      if (DEBUG.shards > 0) this.save.light = { ...this.save.light, shards: DEBUG.shards };
      else delete this.save.light;
      if (this.save.light && DEBUG.shards < 10) {
        delete this.save.light.wings;
        delete this.save.light.worn;
      }
      writeSave(this.save);
    }
    // Tyrael's wings, the save's (HOR-3194): their frames and their button's picture, ahead of the first draw.
    if (wingsGranted(this.save)) this.fetchWings();
    // The Shattered Light's lights (HOR-3194): the act's shard, Tyrael after Baal.
    this.lighting.beacons = () => this.questLights();
    this.lighting.objects = () => this.scenery.fieldLights();
    // Only a run in play says how the frames keep up: the menus, panels and held screens are cheap.
    if (renderScale) renderScale.measuring = () => this.state === 'playing' && !this.hud.skillsOpen && !this.hud.questLogOpen;
    this.art = createArt(app.renderer, assets);
    this.ui = assets.ui;
    useMonsterData(assets.monsters);
    this.bank = new MonsterBank(this.art);
    this.classArt = new ClassArtBank(this.art, this.bank);
    // The mercenaries' rows, names and panel art (HOR-1679), for his panel (HOR-1682) and mercDollOn.
    void loadHirelings().then((hirelings) => {
      this.hirelings = hirelings;
      if (hirelings && assets.ui) this.hud.useHirelings(hirelings);
    });
    if (assets.ui) {
      this.hud.useD2Ui(assets.ui);
      useWorldFonts(assets.ui);
      this.actCard = new ActCard(assets.ui);
      this.actCard.onShown = (card) => this.hud.actCardUp(card);
      this.actCard.onHidden = () => this.hud.actCardDown();
    }
    this.ground = new Ground(this.art.groundTile, assets.floors);
    this.shadows = new Shadows(this.art, app.renderer.name === 'canvas');
    this.scenery = new Scenery(assets.scenery);
    this.sceneryManifest = assets.scenery?.manifest ?? null;
    // Act I's dirt paths (HOR-4918): each wild set's own, joining its rooms. The floor lays their shapes, and the
    // scenery keeps its stamps and scattered pieces off them.
    const paths = new Map<string, PathNet | null>();
    const pathsOf = (set: string | null) => {
      if (!set || !PATH_SETS.has(set)) return null;
      let net = paths.get(set);
      if (net === undefined) {
        const plan = this.scenery.roomPlan(set);
        net = plan && new PathNet(plan);
        paths.set(set, net);
      }
      return net;
    };
    this.ground.pathsOf = (floor) => pathsOf(pathSetOf(floor));
    this.scenery.reserved = (tx, ty, set) => pathsOf(set)?.isPath(tx, ty) ?? false;
    this.automap.useArt(assets.automap ?? null);
    this.weather.useFloors(assets.floors?.manifest);
    this.floorMaterials = tileMaterials(assets.floors?.manifest);
    this.scene.addChild(this.ground.view, this.weather.floor, this.shadows.view, this.layer);
    // The world's added art (missiles, flames, lit parts) drawn in its neighbours' batches (worldBatch.ts, HOR-711).
    batchWorld(app.renderer, this.layer);
    this.layer.addChild(this.lighting.glow);
    this.lighting.glow.zIndex = RUN_GLOW_Z;
    this.scene.filterArea = app.screen;
    app.stage.addChild(this.scene, this.labels, this.lighting.shade, this.weather.sky, this.thiefArrows.view, this.waypointArrow, this.automap.view);
    this.input.attachPointer(app.canvas);
    // The touch buttons and D2's mini panel (HOR-198) do what C, T and Esc do; as with D2's, a second press on Skill
    // Tree or Game Menu closes what the first opened (the character screen has its own close button over the panel).
    // Weapon swap's I / II (HOR-5670): the inventory's tabs and the touch screen's toggle.
    // A click there swaps with an item in her hand (HOR-7428, swapWeaponSet's `button`), logged as W's is. The control
    // panel's I / II in a run (HOR-9423) is pressed as W itself is (pressSwap).
    this.hud.bindSwap(
      () => void this.command('swap', true),
      () => void this.pressSwap(),
    );
    this.hud.bindPanels({
      character: () => {
        if (this.state === 'playing') this.command('character', 'playing');
        else if (this.state === 'camp' && !this.swapping) this.openCharacter('camp');
      },
      // D2's Party button: the mercenary's panel, as O (HOR-1682).
      party: () => this.command('merc'),
      skills: () => this.toggleSkillTree(),
      automap: () => this.automap.toggle(),
      quests: () => this.toggleQuestLog(),
      menu: () => {
        this.hud.closeQuestLog();
        if (this.state === 'paused' && !this.displayHold.quiet) return this.resume();
        if ((this.state === 'playing' || this.state === 'camp') && this.hud.skillsOpen) this.hud.toggleSkills(this.kit);
        this.pause();
      },
    });
    // A click or tap on a belt slot drinks from it (HOR-142).
    this.hud.bindBelt((column) => this.command('drink', column), this.art.items?.pickupIcons ?? {});
    // A right-click or a long press on a held skill's slot rests it, or takes it up again (HOR-373).
    this.hud.bindRest((id, gear) => this.command(gear ? 'gearRest' : 'rest', id));
    // Skill modifiers (HOR-2581): the class's points and options, set from the skill window, on the hero at once.
    // AUTO STATS turned on or off mid-run changes what plays: its act's log keeps it (HOR-7086).
    watchAutoStats((on) => this.logCommand({ game: 'autoStatsOn' }, [on]));
    // PULL LOOT too (HOR-8113): the act's end pulls its gear and chests to her or leaves them, as it says.
    watchEndPull((on) => this.logCommand({ game: 'endPullOn' }, [on]));
    // AUTO OPEN CHESTS too: the act's unopened chests open as its portal opens, or wait on the floor as before.
    watchOpenChests((on) => this.logCommand({ game: 'openChestsOn' }, [on]));
    this.hud.bindMods({
      points: () => modPoints(this.save, this.kit.id),
      options: (id) => SKILL_MODS[id] ?? [],
      active: (id) => this.save.skillMods?.[this.kit.id]?.on[id] ?? null,
      // Through the command door (HOR-7086): a modifier set mid-run changes what plays.
      set: (id, option) => void this.command('mod', id, option),
    });
    this.hud.bindReport(() => this.openReport());
    // A tap on the run's clock steps through the damage a second, a phone's L (HOR-2583).
    this.hud.bindClockTap(() => this.toggleDps());
    initAudio(assets.audio);

    // The keys' names as the player's keyboard prints them (keys.ts, HOR-5672).
    void learnLayout();
    addEventListener('keydown', (e) => {
      if (e.defaultPrevented) return; // an overlay already handled it
      // A popup of online play's over the camp (HOR-7092) takes the keys till it's answered.
      if (this.onlinePopupUp && this.state === 'camp') return;
      // The keys are Options' KEYBOARD's (keys.ts, HOR-5672); Esc is fixed.
      // Esc closes the skill tree first, as it closes D2's open panels before its menu; in the camp too (HOR-1276). Space
      // too, D2's clear screen (HOR-3379), which hud.ts's other panels take.
      if ((e.code === 'Escape' || clearsScreen(e)) && (this.state === 'playing' || this.state === 'camp') && this.hud.skillsOpen) {
        if (clearsScreen(e)) e.preventDefault();
        this.hud.toggleSkills(this.kit);
      }
      else if (e.code === 'Escape' || isKey(e, 'menu')) {
        // D2's menus over the run take their own keys: Esc goes back from Options, then returns to the game.
        if (!this.frontend?.open) this.pause();
      }
      else if ((isKey(e, 'character') || isKey(e, 'inventory')) && this.state === 'playing') this.command('character', 'playing');
      // The camp's inventory and character screen (HOR-1129), as in D2's town.
      else if ((isKey(e, 'character') || isKey(e, 'inventory')) && this.state === 'camp' && !this.swapping) this.openCharacter('camp');
      // H: the character screen with the Charms window open (HOR-1367); over the screen, hud.ts shows or hides the panel.
      else if (isKey(e, 'charms') && !e.repeat && (this.state === 'playing' || (this.state === 'camp' && !this.swapping))) {
        this.hud.openCharms();
        if (this.state === 'playing') this.command('character', 'playing');
        else this.openCharacter(this.state);
      }
      // The mercenary's panel (HOR-1682), D2's hireling panel on O, in a run and in the camp.
      else if (isKey(e, 'mercenary')) this.command('merc');
      else if (isKey(e, 'mute')) this.hud.banner(toggleMute() ? 'Sound off' : 'Sound on', 'normal', { key: 'mute' });
      else if (isKey(e, 'skills')) this.toggleSkillTree();
      // D2's Quest Log (HOR-1637); its own handler shuts it on Q again (hud.ts showQuestLog).
      else if (isKey(e, 'quests') && !e.repeat) this.toggleQuestLog();
      // The HUD's damage a second (HOR-2583), stepping through Options' SHOW DAMAGE.
      else if (isKey(e, 'dps') && !e.repeat && this.state === 'playing') this.toggleDps();
      // D2's automap, over the game as it plays on, and over the camp as over D2's town (HOR-2435). Tab keeps its focus
      // moving on the menus.
      else if (isKey(e, 'automap') && (this.inRun || this.state === 'camp')) {
        e.preventDefault();
        if (!e.repeat) this.automap.toggle();
      }
      // D2's weapon swap (HOR-5670): W, unless rebound. The first W in a browser that moved with WASD says where it went.
      else if (isKey(e, 'swap') && !e.repeat) {
        if (this.pressSwap() && this.state === 'playing') this.wasdNote(e);
      }
      // D2's belt keys. Only in play: the level-up's own handler takes 1-3 for its cards before this one (hud.ts).
      // Not just after the cards close (HOR-3640): a card's key pressed twice in a hurry drank a potion.
      else if (beltOf(e) >= 0 && !e.repeat && this.state === 'playing' && this.cardsRest.lets()) this.command('drink', beltOf(e));
      // A player who moved with W, A, S and D before HOR-5672 finds them moving nothing: once, a line says where they went.
      else if (this.state === 'playing' && !e.repeat) this.wasdNote(e);
    });
    // The pad (HOR-511): its stick walks her through steer(), its buttons press the keys above or do what no key does.
    const pad = new PadControl({
      input: this.input,
      // The camp is walked as a run is (HOR-1129): the stick walks her, its buttons press the keys.
      playing: () => this.state === 'playing' || this.state === 'camp',
      interact: () => (this.state === 'playing' ? this.command('interact') : this.padInteract()),
      pickSkill: (step) => this.padPickSkill(step),
      rest: () => this.padRest(),
    });
    pad.start();
    if (import.meta.env.DEV) installFakePad(pad);
    // A hidden page pauses the run, saves the hero as she stands (HOR-765) and banks its gold (HOR-322): a closed tab, or
    // a phone killing a backgrounded one (often with no pagehide), keeps them as D2's disconnect keeps a character.
    // Closing the desktop app's window, its Quit and its Re-extract (a new page) fire pagehide too; minimizing it hides
    // the page.
    // On the website, the browser asks before the page leaves a run (HOR-1251): Back, Ctrl+W or F5 lost the act's progress
    // in one stroke. Never in the desktop app, where it would keep the window from closing, nor under a tool.
    guardLeaving(window, () => this.inRun && this.state !== 'dead', { desktop: location.protocol === 'app:', automated: navigator.webdriver === true });
    onPageHidden(document, window, (closing) => {
      // An online run's batch goes first, its checksum the world's as the page hid, before the pause and the bank touch
      // anything (HOR-7503: online/page.ts's own listener came after them).
      if (!closing) this.onlineRun?.hidden();
      if (!closing) this.pause();
      this.bankHidden();
    });
    // The desktop app has downloaded a newer build (frontend/updates.ts): a run hears it in its notices column once
    // it's in play (tick()); the main menu offers the restart, and says so itself.
    updates.onReady((build) => {
      if (this.state !== 'select' && this.state !== 'town') this.updateNotice = build;
    });

    // Pixi hands over at most 100 ms a frame unless told otherwise: MAX_FRAME's worth (HOR-286).
    app.ticker.minFPS = 1 / MAX_FRAME;
    // Phones draw at 60 fps at most, saving battery and heat without costing the 30 Hz simulation a tick.
    if (PHONE) app.ticker.maxFPS = 60;
    this.syncRunActive();
    // A frame that throws is noted and the next one runs: Pixi's ticker would otherwise stop for good, freezing the
    // screen on whatever it showed (black, behind the veil between acts: HOR-197).
    app.ticker.add((ticker) => {
      try {
        this.through(() => this.tick(ticker.deltaMS / 1000));
        this.syncRunActive();
      } catch (error) {
        this.frameGuard.fail('frame', error);
      }
      if (this.frameGuard.endFrame(ticker.deltaMS / 1000)) attempt('frame: notice', () => this.hud.banner(FAILING_NOTICE, 'rare', { key: 'frame-failing', ms: 15000 }));
    });
    // Where the run stood, for COPY DIAGNOSTICS.
    diagnostics.fact('run', () => {
      const world = this.world;
      if (!world) return `none (${this.state})`;
      // Between runs in the Rogue Encampment (HOR-1129): no run to tell of.
      if (this.camp) return `${this.kit.id} in the Rogue Encampment, ${this.state}`;
      const where = this.runPlace(world, true);
      // A tier's run names its tier: "hell" alone read as a plain Hell run's (HOR-3311).
      const difficulty = world.terror ? `${this.difficulty} (terror ${world.terror.tier})` : this.difficulty;
      return `${this.kit.id}, ${difficulty}, ${where}, ${Math.floor(world.time)} s, level ${this.level}, ${this.state}, ${world.enemies.length} monsters`;
    });
    // Whose game files, and whether D2's menus and Charsi's store panel draw on them, with why not (HOR-2524): the plain
    // class select and Charsi's plain card look finished, so their players never say.
    diagnostics.fact('game files', () => filesSource({ desktop: location.protocol === 'app:', own: ownFilesInUse() }));
    // Whether the Warlock is in, or why the extraction left him out (HOR-9488: every Steam install's did, unseen).
    diagnostics.fact('warlock', warlockReport);
    diagnostics.fact('menus', () => (early.plain ? `plain class select (${early.plain})` : "D2's"));
    // Whether the sound runs, and the sliders and mute (HOR-4252): reports of silence said nothing of either.
    diagnostics.fact('sound', audioReport);
    // D2's fonts drawn by stand-ins, when the extraction had none (fontStandIn.ts, HOR-2524).
    diagnostics.fact('fonts', () => standInsSaid(assets.ui));
    // Scenery the extraction left out because the player's MPQ held it damaged (HOR-2702).
    diagnostics.fact('skipped game files', () => assets.scenery?.manifest.skipped?.join(', ') || null);
    diagnostics.fact('store', () => {
      const missing = storeMissing(assets.ui);
      return missing ? `plain card (${missing})` : "D2's";
    });
    // How the hero was steered and what came of it (HOR-4307: phones that wouldn't move, or moved only diagonally), and
    // what the input is doing as the report is made: a key held down that never came up shows here.
    diagnostics.fact('steering', () => `${this.steerWatch.describe()}; now ${this.input.describe()}, ${inputMode()} mode`);
    // What killed the hero last (HOR-963), so a player's report of a one-shot says what dealt it.
    diagnostics.fact('death', () => (this.lastDeath ? describeDeath(this.lastDeath) : null));
    diagnostics.fact('monster art', () => `${Math.round(this.bank.bytes / 1e6)} MB held, peak ${Math.round(this.bank.peak / 1e6)} MB`);
    // What the GPU holds (HOR-1249), with its peak as the diagnostics and the session trail read it, every few seconds.
    let texturesPeak = 0;
    diagnostics.fact('textures', () => {
      const bytes = gpuTextureBytes(this.app.renderer);
      if (bytes === null) return null;
      texturesPeak = Math.max(texturesPeak, bytes);
      return `${Math.round(bytes / 1e6)} MB on the GPU, peak ${Math.round(texturesPeak / 1e6)} MB`;
    });
    // Where a stall caught the run (frameStats.ts, HOR-466): the act and its clock, the act boss up, art on its way.
    describeStalls(() => {
      const world = this.world;
      if (!world) return this.state;
      const where = this.runPlace(world);
      const boss = world.actBoss && !world.actBoss.dead ? ', act boss up' : '';
      return `${where} ${formatTime(world.time - world.actStart)}${boss}${this.bank.loading ? ', art loading' : ''}`;
    });

    // No run yet: keep the HUD out of sight under the title and menus.
    document.body.classList.add('no-run');
    this.boot(early);

    // Dev only: inspect the running game from the console as `game`; in any build with ?smoke on a page this machine
    // serves itself, for the smoke gate and the tools (site.ts exposesGame, HOR-8105), never on the website or the app.
    if (import.meta.env.DEV || DEBUG.smoke) Object.assign(window, { game: this });
    // Dev only: ?cain frees Deckard Cain in the save, and ?cain=log fills his Quest Log with every state (HOR-1637,
    // questLog.ts devCainRecord). No dev build's run counts, so nothing here can earn one.
    if (import.meta.env.DEV && DEBUG.cain) {
      this.save.cain = devCainRecord(ROSTER.map((entry) => entry.id), DEBUG.cain);
      writeSave(this.save);
    }
    // Dev only: the balance harness's act-start checkpoints (HOR-216), saved and restored through window.__checkpoints.
    if (import.meta.env.DEV) {
      const game = this;
      void import('./checkpoint.ts').then(({ installCheckpoints }) => {
        // Getters stay getters: Object.assign would read them once.
        const host = Object.defineProperty(this.runHost(), 'state', { get: () => game.state }) as RunHost & { readonly state: string };
        installCheckpoints(
          Object.assign(host, {
            gear: () => ({ equipped: game.equippedOf(game.kit.id), inventory: game.inventoryOf(game.kit.id) }),
            setGear: (equipped: Equipped, inventory: Item[]) => {
              game.save.equippedByClass[game.kit.id] = equipped;
              game.save.inventoryByClass[game.kit.id] = inventory;
              writeSave(game.save);
            },
            stopTicker: () => game.app.ticker.stop(),
            onActStart: (hook: () => void) => void (game.actStarted = hook),
          }),
        );
      });
      // And its hand between runs (HOR-2215): the camp's people as their menus call them, on window.__hand.
      void import('./harnessHand.ts').then(({ installHand }) =>
        installHand({
          save: () => game.save,
          cls: () => game.kit.id,
          setCounts: (on) => void (game.harnessCounts = on),
          write: () => void writeSave(game.save),
          regift: (cls, change) => game.regift(cls, change),
          cainHandOver: (cls) => game.cainHandOver(cls),
          mercLevel: (type) => game.campMercLevel(type),
          modsChanged: () => void (game.world && (game.world.player.skillMods = skillModsOf(game.save, game.kit.id))),
        }),
      );
    }
  }

  /** The run as resume.ts saves and restores it (HOR-314), and the harness's checkpoints build on (checkpoint.ts). */
  private runHost(): RunHost {
    const game = this;
    return {
      get world() {
        return game.world;
      },
      get build() {
        return game.build;
      },
      cls: () => game.kit.id,
      difficulty: () => game.difficulty,
      run: () => ({
        xp: game.xp,
        level: game.level,
        // And the one on offer, not taken yet (HOR-765): a page hidden over the level-up's cards keeps it owed.
        pendingLevelUps: game.pendingLevelUps + game.slotPicks.length + (game.state === 'levelUp' && !game.boonsOpen ? 1 : 0),
        pendingChests: [...game.pendingChests],
        buildFullAt: game.buildFullAt,
        ...(game.continuedAt !== null && { continuedAt: game.continuedAt, pastBaal: game.world.pastBaal ?? 1 }),
        // A run of The Siege (HOR-8155) carries its clock, not a tier of the climb.
        ...(game.world.terror && !game.world.siege && { terror: game.world.terror.tier }),
        // Its boons as plain data (boons.ts saveBoons): a hand on offer stays owed, so CONTINUE offers it again. Its clock
        // as it stands now, a wait at an act's portals folded into its start (siege.ts siegeSaved, HOR-8616).
        ...(game.world.siege && { siege: { ...siegeSaved(game.world.siege, game.world.time, game.world.time), ...(game.world.siege.boons && { boons: saveBoons(game.world.siege.boons) }) } }),
        ...(game.redraftOwed > 0 && { redraft: game.redraftOwed }),
        ...(game.tainted && { tainted: true as const }),
        ...(game.world.thief && { thief: { ...game.world.thief } }),
        ...(game.world.krampus && { krampus: { ...game.world.krampus } }),
        ...(game.world.hornsDrop && { horns: true as const }),
        ...(game.world.light !== undefined && { light: game.world.light }),
        // The charges her gear has spent (HOR-3570): CONTINUE refilled them.
        ...((charges) => Object.keys(charges).length > 0 && { charges })(spentCharges(game.world)),
      }),
      setRun: (run) => {
        game.xp = run.xp;
        game.level = run.level;
        game.pendingLevelUps = run.pendingLevelUps;
        game.redraftOwed = run.redraft ?? 0;
        if (run.tainted) game.tainted = true;
        // A resumed run's treasure thief is its own roll's (HOR-2552); a new one rolls its own as it first plays.
        if (run.thief && game.resuming) game.world.thief = { ...run.thief };
        // And its Krampus (HOR-9088) and whether it drops Krampus's Horns (HOR-9089): online worked out again from this
        // run's own start stamp and the save it starts from, as its replay does with the same (HOR-9118, HOR-9455,
        // christmas.ts resumedChristmas); offline as it first played.
        if (game.resuming) {
          const christmas = resumedChristmas(run, game.onlineRun?.ticket.now ?? null, hideGiven(game.save));
          if (christmas.krampus) game.world.krampus = { ...christmas.krampus };
          if (christmas.horns) game.world.hornsDrop = true;
        }
        // And its Shattered Light's seed (HOR-3194): CONTINUE lays the act's shard where it lay.
        if (run.light !== undefined && game.resuming) game.world.light = run.light;
        // And what its charges spent (HOR-3570).
        if (run.charges && game.resuming) restoreCharges(game.world, run.charges);
        // The saved build has had its first pick (HOR-420): what it's owed is its pendingLevelUps.
        game.slotPicks = [];
        game.pendingChests = [...run.pendingChests];
        game.buildFullAt = run.buildFullAt;
        game.continuedAt = run.continuedAt ?? null;
        if (run.pastBaal) game.world.pastBaal = run.pastBaal;
        // A continued difficulty's monsters, before the saved act's come (CONTINUED_TAKEN, HOR-383).
        useDifficulty(game.difficulty, !!run.pastBaal);
        // A tier run's (HOR-558): the act it goes into is at the tier's monster level, with its affixes (HOR-548).
        if (run.terror) game.enterTier(run.terror);
        // A run of The Siege's (HOR-8155): its clock, and the tier it stands at.
        if (run.siege) game.enterSiege(run.siege);
      },
      gearTotals: () => gearTotals(game.gearOn, game.charmsOn),
      reset: () => game.reset(),
      hold: () => void (game.state = 'loading'),
      loadSkillArt: (skills) => game.classArt.start(game.kit, skills),
      settle: () => {
        // Stat points a run comes back with, AUTO STATS on, go by the class's split as a banked level-up's do: a kept
        // hero's reset gives her every attribute pick back to spend (HOR-1127).
        if (autoStats() && game.build.unspent) game.autoPlace(() => autoAssign(game.build, game.world.player));
        game.debugSlots();
        game.refreshGear();
        game.keepClassArt();
        game.borrowGearArt();
      },
      travel: (to = 'act', into) => game.travel(to, into),
    };
  }

  /**
   * Takes over D2's front end, whose title is up already (openFrontend), or goes straight into a run with ?class=; the
   * plain class select without the front end.
   */
  private boot(early: EarlyFrontend) {
    this.frontend = early.frontend;
    early.attach(this);
    const preset = DEBUG.cls ? kitFor(DEBUG.cls) : null;
    // Dev only (?carry, HOR-178): the class starts its Nightmare or Hell run having finished the difficulty below.
    const kit = DEBUG.carry;
    if (preset && import.meta.env.DEV && kit) {
      void import('./carryOver.ts').then(({ carryOver }) => {
        carryOver(this.save, preset.id, debugDifficulty() ?? 'normal', kit);
        return this.startClass(preset);
      });
    } else if (preset && import.meta.env.DEV && DEBUG.replay) {
      // Dev only (?replay, HOR-416): a returning player's Normal run, her stash's gear worn and Charsi's ranks bought.
      const replay = DEBUG.replay;
      void import('./carryOver.ts').then(({ replayNormal }) => {
        replayNormal(this.save, preset.id, replay);
        return this.startClass(preset);
      });
    } else if (preset && DEBUG.terror) void this.startDebugTier(preset, DEBUG.terror);
    else if (preset && DEBUG.siege) void this.startDebugSiege(preset, DEBUG.siege === 'infernal');
    else if (preset) void this.startClass(preset);
    else if (early.continuing) void this.continueRun(early.continuing);
    // An online page without D2's menus has no title or main menu to stand on: it opens in its camp (HOR-8196).
    else if (this.campOn && (early.camp || this.bareOnline())) void this.enterCamp();
    else if (this.frontend) this.state = 'select';
    else this.chooseClass();
  }

  /**
   * Between runs: the Rogue Encampment on a page that goes through it (HOR-1129), else D2's main menu, or the plain
   * class select without the front end.
   */
  private toMenu() {
    this.cowTrip.stop();
    // Tools of the Trade's pick and its pools go with the run (HOR-8111).
    this.craftPicks?.hide();
    this.pools?.clear();
    // Charsi's window from the menu shows the bank as it is: the run's gold went in at its end.
    this.deposits.arrive();
    if (this.campOn && (this.frontend || this.bareOnline())) return void this.enterCamp(this.kit, null, true);
    // No camp to say the run's result in (a campfire page): it's not kept for a later one (HOR-8735).
    this.arrivalNote = null;
    this.toMainMenu();
  }

  /** An online page whose D2 menus didn't load (HOR-2524's plain select stands in): its camp is still its way (HOR-8196). */
  private bareOnline() {
    return !this.frontend && !!onlineHere();
  }

  /** D2's main menu itself (the camp's Esc menu leads there too), or the plain class select without the front end. */
  private toMainMenu() {
    if (!this.frontend) return this.chooseClass();
    this.state = 'select';
    this.syncRunActive();
    this.frontend.menu();
  }

  /**
   * Into the Rogue Encampment (HOR-1129): PLAY's way, and every run's end. The hero is the one a run just ended with,
   * else the one picked last; her art loads under D2's loading screen when it isn't in, the camp's with it. Without the
   * camp's art (an extraction from before HOR-1128) the campfire opens instead, and stays this page's way.
   */
  private async enterCamp(kit: Kit | null = null, waypoint: 'terror' | null = null, fromRun = false) {
    const hero = kit ?? this.kit ?? kitFor(rememberedClass() ?? 'sorceress') ?? kitFor('sorceress')!;
    // Nothing comes into the camp in the hand: it goes back where it came from.
    this.putBack();
    const dressed = !this.redress && this.kit?.id === hero.id && Object.keys(this.heroLook.anims).length > 0;
    this.redress = false;
    if (!dressed) this.lookVersion++;
    // D2's names for Kashya's hirelings (HOR-1680) come in with the camp, small beside it.
    void loadMercNames();
    const loading = Promise.all([loadCamp(), dressed ? null : loadClass(hero), dressed ? null : loadHeroLook(hero, this.equippedOf(hero.id))]);
    if (!dressed) {
      this.state = 'loading';
      if (this.frontend) await this.frontend.loading(loading);
    }
    const [art, cls, look] = await loading;
    if (!art) {
      // An extraction without the town keeps the campfire for good. Art that failed to load (a picture that never came,
      // HOR-8196) is tried again on the next way in; the campfire stands in meanwhile, and the page says why.
      const failed = !!campArtFailed();
      if (!failed) this.campOn = false;
      this.state = 'select';
      document.body.classList.add('no-run');
      const frontend = this.frontend;
      if (!failed) return frontend ? frontend.campfire(hero.id) : this.chooseClass();
      if (frontend) return frontend.popup(CAMP_ART_FAILED, () => frontend.campfire(hero.id));
      this.chooseClass();
      return void this.hud.banner(CAMP_ART_FAILED.text, 'normal', { key: 'camp-art-failed', ms: 15_000 });
    }
    if (cls) {
      this.kit = hero;
      this.heroLook = look ?? compositeLook(Object.keys(cls.anims).length ? cls.anims : await loadHero(hero), hero.id);
      keepOnly(this.heroLook);
    }
    this.frontend?.hide();
    this.classSelect?.hide();
    this.layCamp(art, null, false, fromRun);
    void this.syncForge(hero.id);
    // Back from a tier (HOR-558, HOR-1131): the waypoint's panel up on its offers, as the campfire's TERROR panel was.
    if (waypoint) this.takeWaypoint(waypoint);
    this.onlineCampArrived();
  }

  /**
   * The camp laid out in the world, the hero by its waypoint (camp.ts arrivalSpot): no monsters, no clock, nothing of the
   * last run left, D2's town by day, its fires and the hero's glow lit (HOR-3672), and its music. `swapped`: a hero swapped in at `at` (HOR-1223),
   * under the swap's fade, which stays down; she faces the fire as the ring does. Resolves as the ring's heroes stand.
   */
  private layCamp(art: CampArt, at: { x: number; y: number } | null = null, swapped = false, fromRun = false) {
    this.leaveCamp();
    this.warmHero(true);
    this.walkTarget = null;
    lightBarTarget(this.barTarget, null);
    this.barTarget = null;
    this.leaveSmith();
    this.clearing = null;
    this.cowPortal = null;
    this.griswold = null;
    this.search?.remove();
    this.search = null;
    // Ended in Tristram (HOR-2032): its map goes before the camp lays its own.
    this.leaveTristramMap();
    this.parkedCowPortal = null;
    // ?inifuss=scroll or =key (HOR-1634): the test's item, before Akara is talked to.
    this.giveSearchItem();
    this.trade = null;
    this.hud.clearNotices();
    this.hud.noticesClearOf(null);
    // The last run's journeys and timers are over.
    this.runId++;
    if (!swapped) this.veil.clear();
    this.campGlide = null;
    this.clearLayer();
    for (const child of this.labels.removeChildren()) child.destroy();
    const hero = new HeroView();
    if (!this.heroLook.anims[this.kit.modes.idle]) hero.showStill(this.art.player);
    this.layer.addChild(hero);
    // A new hero as every run of the class starts, or the hero she is (HOR-1428): her saved run's or her kept one's, at
    // her level with her build, as the ring's heroes are named (campSelf) and as D2's town has her.
    this.build = newBuild(this.kit, 'normal');
    this.level = 1;
    this.xp = 0;
    this.deathTime = null;
    this.castRest = Infinity;
    this.moving = false;
    // None of a Siege run's boons (charmsFor): the world is still the run's that ended (HOR-8788).
    const charms = this.charmsFor(this.kit.id, false);
    let player = this.makePlayer(hero, this.kit.id, undefined, charms);
    this.gearOn = activeGear(this.equippedOf(this.kit.id), player.level, this.kit.id);
    this.charmsOn = charms;
    this.gearOnTotals = gearTotals(this.gearOn, this.charmsOn);
    this.gearOnSockets = socketsWorn(this.gearOn);
    let self = campSelf(this.save, this.kit.id);
    if (self) {
      // As a saved run is put back (resume.ts restoreRun): Charsi's points, the build, each level and pick replayed.
      try {
        applyRunPowerUps(this.save, this.build);
        applyBuild(this.build, self.build);
        replayHero(player, self.build.history, gearTotals(this.gearOn, this.charmsOn));
        this.level = this.build.level = player.level = self.run.level;
        this.xp = self.run.xp;
      } catch (error) {
        // Never a camp she can't stand in: one that can't be replayed (it never should, the save is checked as it's
        // read) is a new hero here, and her run or kept hero stays as it is for the waypoint.
        console.error('Could not stand the hero in the camp as she is', error);
        self = null;
        this.build = newBuild(this.kit, 'normal');
        this.level = 1;
        this.xp = 0;
        player = this.makePlayer(hero, this.kit.id, undefined, charms);
      }
    }
    this.world = this.newWorld(player);
    // The run's shrines go with it (HOR-1934): their art and names went with the layers above, and a click in the camp
    // asked them whether it was on one, and threw on the first unused one's freed name, so no click walked her.
    this.scenery.shrines.reset(this.world);
    this.shrineGoal = null;
    if (self) {
      // What her class's upkeep gives her (the Barbarian's Strength), and what of her gear works at her level (HOR-451),
      // as a restored run has them.
      this.kit.setUp?.(this.world);
      this.refreshGear();
    }
    player.life = player.maxLife;
    this.world.time = 0;
    this.layout();
    // Deckard Cain stands in it once the save says he's free (HOR-1635); in Hardcore's, the graves of its fallen in their
    // graveyard, its yard cleared (HOR-3538). Its names go over the light's shade, as D2 prints names unlit (Hardcore's
    // camp is at night).
    // The book of the boards is online's alone (HOR-7493): offline play has no leaderboard.
    const view = new CampView(art, this.world, undefined, { cain: cainFreed(this.save), graves: hardcore() ? graves(this.save.fallen, art.manifest.graves?.length ?? 0) : [], graveyard: hardcore(), names: this.labels, board: !!onlineHere() });
    // By the waypoint, as D2 puts a hero who comes home by one; a hero swapped in where she stood (HOR-1132).
    const spot = at ?? (view.waypoint ? arrivalSpot(art.grid, view.waypoint) : { x: 0, y: 0 });
    player.x = spot.x;
    player.y = spot.y;
    player.facingX = 0;
    player.facingY = 1;
    const fire = swapped ? art.manifest.objects.find((o) => o.kind === 'bonfire') : null;
    const toFire = fire ? SimMath.hypot(fire.x - spot.x, fire.y - spot.y) : 0;
    if (fire && toFire > 1) {
      player.facingX = (fire.x - spot.x) / toFire;
      player.facingY = (fire.y - spot.y) / toFire;
    }
    // At Christmas, its tree by the waypoint (HOR-9087, christmas.ts), and after it while twelve presents wait to be
    // brought (HOR-9089): a hero who took the twelfth on its last day still has the tree to bring them to.
    const tree = christmasLook(DEBUG.christmas) || hornsOwed(this.save) || maskOwed(this.save) || lashOwed(this.save) || hideOwed(this.save) ? christmasArt(this.sceneryManifest) : null;
    this.christmasTree = tree ? new ChristmasTree(this.layer, tree) : null;
    view.setTree(this.christmasTree);
    this.camp = { view, art, waypoint: new WaypointWalkUp(!!at), talkTo: null, headway: new Headway(), walls: null, heroes: [], glows: new Map(), cainSpoke: false, hintAt: this.world.time };
    // Till the waypoint is first taken, the camp names its way out and its heroes (HOR-1290): the line on arrival, not
    // on a swap, and the waypoint's name over it.
    if (campHintDue(this.save)) {
      view.nameWaypoint = true;
      if (!swapped) this.hud.banner(TOUCH ? CAMP_TOUCH_HINT : CAMP_HINT, 'normal', { key: 'camp-hint', ms: CAMP_HINT_MS });
    } else if (!swapped && view.npc(DARK_WANDERER.id) && wandererHintDue(this.save)) {
      // Then, once, the Dark Wanderer by the bonfire (HOR-3538): the way to the other save.
      this.hud.banner(WANDERER_HINT[saveMode()], 'normal', { key: 'camp-hint', ms: CAMP_HINT_MS });
      wandererNamed(this.save);
      writeSave(this.save);
    }
    // The class's copies folded into one hero (HOR-2275): said once, in gold, the first time the camp stands her.
    const note = oneHeroNote(this.save, this.kit.id);
    if (note) {
      this.hud.banner(note, 'unique', { key: 'one-hero', ms: ONE_HERO_NOTE_MS });
      oneHeroNoted(this.save, this.kit.id);
      writeSave(this.save);
    }
    // The run the blue portal ended, said once as the camp stands her (HOR-8735): its tier's clear, or The Siege's place.
    if (this.arrivalNote && !swapped) this.hud.banner(this.arrivalNote, 'unique', { key: 'arrival', ms: ARRIVAL_NOTE_MS });
    this.arrivalNote = null;
    // Akara refills the missing part of the remembered belt mix on coming back to camp (QoL suite #7): only on return
    // from a run, not on a swapped hero or a Hero Swap mid-camp, never while an online roll waits, and silent when the
    // belt is already full.
    if (fromRun && !swapped && beltAutoRefill() && !onlineHere()?.sync.rolling) this.autoRefillBelt(this.kit.id);
    const standing = this.standHeroes(this.camp);
    // Its people and its chickens and cows cast D2's shadows (monstats2.txt Shadow).
    this.shadows.casters = [...view.npcs.map((npc) => npc.sprite), ...view.animals.map((animal) => animal.sprite)];
    // The Blood Moor's floor, for wherever the view reaches past the town map (HOR-1222, render): hidden till then.
    void this.ground.setArea(CAMP_GROUND);
    this.ground.view.visible = false;
    // Lit as Act I's by day, its bonfire and torches casting D2's lights as Tristram's fires do (HOR-3672). Its floor
    // lies in the world layer (campView.ts, GROUND_Z), over the scene's glow: the glow goes over it and its shadows.
    this.lighting.setting = campLight();
    this.lighting.fixed = view.lights;
    // Its zIndex set once in the layer: Pixi sorts whichever parent holds a child whose zIndex is set.
    this.layer.addChild(this.lighting.glow);
    this.lighting.glow.zIndex = GROUND_Z + 1.5;
    // Hardcore's at night under Tristram's music (HOR-3538); Softcore's by day to the town's.
    if (hardcore()) this.campAtNight(view);
    else playMusic('town');
    // Its people's voices (HOR-1130): Charsi's from audio.json, the others' from the Town part.
    const voices = new Set(Object.keys(CAMP_ROLES).flatMap((id) => [`${voiceOf(id)}.greeting`, `${voiceOf(id)}.farewell`]));
    // Cain's "Stay a while and listen" (HOR-1635), and the Quest Log's chime.
    voices.add('cain.listen').add('quest.done');
    // Akara's Search for Cain lines (HOR-1634).
    for (const key of AKARA_VOICES) voices.add(key);
    // And its chickens' clucks and cows' moos (HOR-1295), and the heroes', as one is swapped in (the campfire's select lines).
    const animals = new Set(Object.keys(art.manifest.animalSounds ?? {}));
    // And Diablo's warning (HOR-3538, audio.ts diabloWarns): as the Dark Wanderer takes her into Hardcore, and as a
    // Hardcore hero dies.
    voices.add('taunt.diablo');
    // And Charsi's Forge's (HOR-6256): her hammer at each try, the Hellforge's flash and blow, silent in a camp no run had loaded.
    loadSounds((key) => voices.has(key) || animals.has(key) || key.startsWith('select.') || key.startsWith('forge.'));
    // And the items' (HOR-1671): the stash's, Charsi's and the smiths' pickups, put-downs, buys and sales, before any run.
    loadItemSounds();
    document.body.classList.remove('no-run');
    document.body.classList.add('in-camp');
    this.state = 'camp';
    this.syncRunActive();
    performance.mark('d2s:camp');
    return standing;
  }

  /**
   * Empties the world layer for a new scene, keeping the floor's glow in it (RUN_GLOW_Z): every other child is
   * destroyed.
   */
  private clearLayer() {
    this.layer.removeChild(this.lighting.glow);
    for (const child of this.layer.removeChildren()) child.destroy();
    this.layer.addChild(this.lighting.glow);
  }

  /**
   * Hardcore's camp (HOR-3538, docs/design/2026-10-26-hardcore.md "Grim, with D2's own means"): D2's Rogue Encampment at
   * night, the run's light radius round the hero and the light its torches and bonfire give (the camp's own, HOR-3672,
   * at NIGHT_FIRES), the rest dark; Tristram's music over the camp's own ambience; "Hardcore" in red under its name at the top right
   * (body.hardcore-camp). Its names show over the dark, as D2 prints names unlit. Without ?nolights' lights, the night
   * is the day's.
   */
  private campAtNight(view: CampView) {
    this.lighting.night = true;
    // Its fires reach less far into the night: the camp's own lights (HOR-3672) at NIGHT_FIRES of their radius.
    this.lighting.fixed = view.lights.map((l) => ({ ...l, light: { ...l.light, radius: l.light.radius * NIGHT_FIRES } }));
    this.namesOverShade(true);
    playMusic('tristram');
    playAmbience('Rogue Encampment', 0);
    document.body.classList.add('hardcore-camp');
  }

  /**
   * The world's names over the light's shade (`on`, Hardcore's camp at night, HOR-3538), or under it, as a run has them:
   * the shade multiplies what's under it, so a name far from a light would be lost in the dark.
   */
  private namesOverShade(on: boolean) {
    const { stage } = this.app;
    const shade = this.lighting.shade;
    if (shade.parent !== stage || this.labels.parent !== stage) return;
    const labels = stage.getChildIndex(this.labels);
    const at = stage.getChildIndex(shade);
    if (on ? at > labels : at < labels) stage.setChildIndex(shade, labels);
  }

  /** The camp goes: into a run, the campfire or the menu. */
  private leaveCamp() {
    this.christmasTree?.leave();
    this.christmasTree = null;
    const camp = this.camp;
    if (!camp) return;
    // A popup of online play's left unanswered goes with the camp (the front end shows what comes next in its place).
    this.onlinePopupUp = false;
    camp.view.remove();
    for (const hero of camp.heroes) hero.remove();
    for (const glow of camp.glows.values()) glow.remove();
    this.camp = null;
    this.campGlide = null;
    this.campSeen = null;
    // A walk to one of its people goes with it (HOR-8451): kept, a run's hold after a press steered off took her back
    // toward Charsi's spot, where the replay, which never stood in the camp, walked to the cursor.
    this.campGoal = null;
    // The standing heroes' idles go with it, at the next keepOnly (the run's look, or the next camp's).
    pinLooks([]);
    this.campLooks.clear();
    this.shadows.heroes = [];
    this.shadows.casters = [];
    this.ground.view.visible = true;
    this.lighting.setting = null;
    this.lighting.fixed = [];
    // Hardcore's night goes with it (HOR-3538).
    this.lighting.night = false;
    this.namesOverShade(false);
    this.lighting.glow.zIndex = RUN_GLOW_Z;
    document.body.classList.remove('in-camp', 'hardcore-camp');
  }

  /**
   * A frame in the camp: she walks where she's steered, sliding along what's in the way (camp.ts slide), its people and
   * fires play on; sent to one of them (or the stash), she talks to her once near (HOR-1130), and onto the waypoint is
   * the way to a run.
   */
  /**
   * T, the mini panel's Skill Tree and the pad's: D2's skill tree, read-only, in a run and in the camp (HOR-1276), as
   * D2's T opens it in town; not while the heroes swap at the bonfire. Again to close.
   */
  private toggleSkillTree() {
    if (this.state === 'playing' || (this.state === 'camp' && (this.hud.skillsOpen || !this.swapping))) this.hud.toggleSkills(this.kit);
  }

  private updateCamp(dt: number) {
    const camp = this.camp;
    if (!camp) return;
    const { player } = this.world;
    const { view } = camp;
    this.world.time += dt;
    // The town heals, as D2's does.
    player.life = player.maxLife;
    let steered = this.steer(player, this.sampleIntent());
    // Changing heroes (HOR-1223), she stands where she is till the fade has lifted: a click or a key walks her nowhere.
    // Nor while her skill tree or the Quest Log is open over the camp (HOR-1276, HOR-1637), as a run holds for them.
    if (this.swapping || this.hud.skillsOpen || this.hud.questLogOpen || this.onlinePopupUp) {
      steered = { x: 0, y: 0 };
      this.walkTarget = null;
    }
    const fromX = player.x;
    const fromY = player.y;
    // The camp's indoor stride (QoL suite #1): campMoveSpeed scales her pace without touching her own speed.
    // In steps of a few units, so a slow frame doesn't take her through a wall a subtile thick.
    const reach = SimMath.hypot(steered.x, steered.y) * campMoveSpeed(player.speed) * dt;
    const steps = Math.max(1, Math.ceil(reach / 4));
    for (let i = 0; i < steps; i++) {
      const next = slide(view.grid, player.x, player.y, (steered.x * campMoveSpeed(player.speed) * dt) / steps, (steered.y * campMoveSpeed(player.speed) * dt) / steps, view.obstacles);
      player.x = next.x;
      player.y = next.y;
    }
    const mx = player.x - fromX;
    const my = player.y - fromY;
    const walled = SimMath.hypot(mx - steered.x * campMoveSpeed(player.speed) * dt, my - steered.y * campMoveSpeed(player.speed) * dt) > 0.01;
    // Held while the heroes swap or a panel is over the camp: steered nowhere, none of the watch's business.
    const held = steered.x === 0 && steered.y === 0;
    this.watchSteering({ source: held ? null : this.steeredBy, want: steered, x: player.x, y: player.y, speed: campMoveSpeed(player.speed), dt, held, walled });
    const moved = SimMath.hypot(mx, my) > 0.01;
    if (moved) {
      const length = SimMath.hypot(mx, my);
      player.facingX = player.steerX = mx / length;
      player.facingY = player.steerY = my / length;
      player.stillFor = 0;
    } else player.stillFor += dt;
    // Sent somewhere she can't get to, she stops once she's made no headway for a moment: sliding to and fro along the
    // edge of what blocks her isn't headway (HOR-1393).
    if (!this.walkTarget) camp.headway.clear();
    else if (!camp.headway.step(this.walkTarget, player.x, player.y, dt)) this.walkTarget = null;
    player.animTime += dt;
    player.stride += runFrames(mx / dt, my / dt, dt, this.heroLook.stride);
    this.moving = moved;
    const { hover } = this.input;
    const { x, y } = this.layer.position;
    const pointed = hover && { x: (hover.x - x) / this.scale, y: (hover.y - y) / this.scale };
    // D2's "!" over whoever has something new to say to the hero played (HOR-2027): it goes with the talk that clears it.
    view.alerts(questGivers(this.save, this.kit.id));
    view.update(player, dt, pointed);
    this.christmasTree?.update(dt);
    // Till the waypoint is first taken it's shown without a word (HOR-3760): its glow pulsing, an arrow over it, and a
    // trail on the ground to it from wherever she stands, for players who read neither English nor Korean.
    view.cue?.update(campHintDue(this.save), player, this.campWalls(camp), this.world.time);
    // Wandered off to the gate or the bridge before taking the waypoint, she's told again where the way out is
    // (HOR-2778): the same line, after a rest, while the waypoint is off the screen with its name over it.
    if (campHintAgain(campHintDue(this.save), waypointInView(view.waypoint, campEye(view.grid, player, this.screenView().halfW, this.screenView().halfH), this.screenView().halfW, this.screenView().halfH), (this.world.time - camp.hintAt) * 1000)) {
      camp.hintAt = this.world.time;
      this.hud.banner(TOUCH ? CAMP_TOUCH_HINT : CAMP_HINT, 'normal', { key: 'camp-hint', ms: CAMP_HINT_MS });
    }
    // The heroes round the bonfire (HOR-1132): their idles, lit and named under the pointer.
    const lit = pointed ? camp.heroes.find((h) => h.under(pointed.x, pointed.y)) : undefined;
    for (const hero of camp.heroes) {
      hero.update(player, dt);
      hero.light(hero === lit);
      // Hers as the played hero's (renderGlow): D2's full-set glow behind her, its art loaded the first time.
      const glow = camp.glows.get(hero);
      if (!glow) continue;
      if (!this.world.art.missiles[GLOW_OVERLAY]) this.loadGlow();
      glow.update(GLOW_OVERLAY, hero.x, hero.y, dt, true, GLOW_ALPHA, GLOW_SCALE);
    }
    if (this.swapping) return;
    // Sent to someone (a click, a tap, the pad), she talks to her once near, as D2's hero does an NPC clicked on.
    const to = camp.talkTo ? view.spots().find((spot) => spot.id === camp.talkTo) : null;
    if (to && inTalkReach(player.x - to.x, player.y - to.y)) return this.talkInCamp(to.id);
    const waypoint = view.waypoint;
    // Steered by a key or the stick (or stuck on the way), she's no longer on her way to either.
    if (!this.walkTarget) {
      camp.waypoint.cancel();
      camp.talkTo = null;
    }
    if (waypoint && camp.waypoint.step(player.x - waypoint.x, player.y - waypoint.y)) this.takeWaypoint();
  }

  /**
   * The camp's walls for a click's way (HOR-2385): its grid with its people and the standing heroes in the way
   * (camp.ts withObstacles), the ground she can walk to from where she comes in by the waypoint. Laid again whenever
   * another hero has come to stand.
   */
  private campWalls(camp: NonNullable<Game['camp']>) {
    const { view } = camp;
    if (camp.walls?.of !== view.obstacles.length) {
      const entry = view.waypoint ? arrivalSpot(camp.art.grid, view.waypoint) : this.world.player;
      camp.walls = { of: view.obstacles.length, map: new MapWalls(withObstacles(view.grid, view.obstacles), { x: 0, y: 0 }, entry) };
    }
    return camp.walls.map;
  }

  /**
   * A click or tap in the camp at (x, y), world units: on one of its people, the stash chest or the waypoint, she's sent
   * to it (HOR-1130); anywhere else, she's sent nowhere but there.
   */
  private clickCamp(x: number, y: number) {
    const camp = this.camp;
    if (!camp || this.swapping) return;
    // One of the heroes round the bonfire: play as her (HOR-1132).
    const hero = camp.heroes.find((h) => h.under(x, y));
    if (hero) {
      camp.talkTo = null;
      camp.waypoint.cancel();
      return void this.swapHero(hero.cls);
    }
    const spot = camp.view.spotAt(x, y);
    camp.talkTo = spot && spot.id !== 'waypoint' ? spot.id : null;
    if (spot?.id === 'waypoint') camp.waypoint.call();
    else camp.waypoint.cancel();
    // One on a cow moos her (HOR-1295); D2 has her unselectable, so the click is the floor's still, a walk there.
    if (!spot) camp.view.cowAt(x, y)?.moo(this.world.player);
  }

  /**
   * The other classes' heroes round the camp's bonfire (HOR-1132, campHeroes.ts), each in her own gear in her idle
   * alone, at her class's place in the ring (camp.ts heroSpots); they stand in the way as the camp's people do. Their
   * idles are kept (pinLooks) while the camp stays, the played hero's whole art beside them.
   */
  private async standHeroes(camp: NonNullable<Game['camp']>) {
    const fire = camp.art.manifest.objects.find((o) => o.kind === 'bonfire') ?? camp.view.waypoint;
    if (!fire) return;
    const spots = heroSpots(camp.view.grid, fire, ROSTER.length, camp.view.obstacles);
    const kits = ROSTER.map((entry) => (entry.id === this.kit.id ? null : kitFor(entry.id)));
    const looks = await Promise.all(kits.map((kit) => (kit ? this.campLook(kit) : null)));
    if (this.camp !== camp) return;
    // A hero whose idle didn't load isn't stood, and the camp says nothing: the report's diagnostics name her (HOR-5682).
    const leftOut = heroesLeftOutNote(kits.flatMap((kit, i) => (kit && !looks[i] ? [kit.name] : [])));
    if (leftOut) diagnostics.note('warn', leftOut);
    kits.forEach((kit, i) => {
      const look = looks[i];
      if (!kit || !look) return;
      const title = titleLine(this.save, kit.id);
      const level = heroLevel(this.save, kit.id);
      const info = [title, level === null ? null : `Level ${level}`].filter((line): line is string => !!line).join(' · ');
      // A hero restarted from level 99 says so under it, in gold (HOR-2278).
      const lines = [kit.name, ...(info ? [info] : []), ...(glowing(this.save, kit.id) ? [RESTARTED_AT_99] : [])];
      // Her name in D2's Hardcore red in Hardcore's camp (HOR-3538), as D2's character screen draws a Hardcore hero's.
      const hero = new CampHero(this.layer, kit.id, lines, spots[i], look, kit.modes.idle, fire, { names: this.labels, nameColor: hardcore() ? 'red' : 'white' });
      camp.heroes.push(hero);
      // The restart's glow on her too (HOR-4646), by the rule that draws it in play: her own record's, earned at 99.
      if (glowing(this.save, kit.id)) camp.glows.set(hero, new RidingOverlay(this.world, { fades: false }));
      camp.view.obstacles.push({ x: hero.x, y: hero.y, room: NPC_ROOM });
    });
    this.shadows.heroes = camp.heroes.map((h) => h.view);
    pinLooks(looks.filter((look): look is HeroLook => !!look));
    keepOnly(this.heroLook);
  }

  /** A standing hero's idle in her gear as it is (HOR-1132), once a stay. */
  private campLook(kit: Kit) {
    const equipped = this.equippedOf(kit.id);
    const key = `${kit.id}|${Object.entries(equipped)
      .map(([slot, item]) => `${slot}:${item?.base}:${item?.name}`)
      .join(',')}`;
    let look = this.campLooks.get(key);
    if (!look) {
      // A class drawn whole (D2R's Warlock, HOR-4429) has no layers to dress: its idle sheet stands instead.
      look = loadIdleLook(kit, equipped).then((dressed) => dressed ?? compositeIdle(kit)).catch((error) => {
        noteError(`camp hero ${kit.id}`, error);
        return null;
      });
      this.campLooks.set(key, look);
    }
    return look;
  }

  /**
   * Plays as the hero clicked round the bonfire (HOR-1132), as a quick, quiet change of D2's (HOR-1223): her class's
   * character-select sound, and the camp fades through black while her whole art loads. Under the black the camp is laid
   * again: she stands where she stood in the ring, facing the fire, the hero just left takes her own place in it in her
   * idle, and the HUD is hers. Then the fade lifts and the camera glides from where it looked onto her. The stash, the
   * inventory, Charsi's stock and the waypoint's starts are hers from then on, as the campfire's pick was.
   */
  private async swapHero(cls: ClassName) {
    const camp = this.camp;
    const kit = kitFor(cls);
    if (!camp || !kit || this.swapping || cls === this.kit.id) return;
    this.swapping = true;
    // The tree was the hero handed over's (HOR-1276), and so was the Quest Log (HOR-1637).
    if (this.hud.skillsOpen) this.hud.toggleSkills(this.kit);
    this.hud.closeQuestLog();
    const standing = camp.heroes.find((h) => h.cls === cls);
    const at = standing ? { x: standing.x, y: standing.y } : null;
    // A click on her is no walk, and nobody she was sent to talks.
    this.walkTarget = null;
    camp.talkTo = null;
    camp.waypoint.cancel();
    play(`select.${cls}`);
    this.lookVersion++;
    // The veil fades on its own clock, so the art's loading can't hold the fade up. A load that fails or never ends
    // can't hold the black up either (HOR-2699): past SWAP_LOAD_LIMIT the fade lifts on the hero played, and a line says.
    // A manifest whose download stalls fails in time rather than hanging for good, and a later pick asks for it again
    // (HOR-6360); the note says which part the swap still waited on.
    const waiting = new Set<string>();
    const loading = loadedWithin('swap', loadLook(kit, this.equippedOf(cls), waiting), SWAP_LOAD_LIMIT, () => [...waiting].join(', '));
    await this.veil.down(SWAP_DOWN);
    const heroLook = await loading;
    if (!heroLook || this.camp !== camp || this.state !== 'camp') {
      this.swapping = false;
      void this.veil.up(SWAP_UP);
      if (!heroLook && this.camp === camp) this.hud.banner(`The ${kit.name}'s art didn't load. Try again in a moment`, 'normal');
      return;
    }
    const from = this.campSeen ?? { x: this.world.player.x, y: this.world.player.y, onMap: true };
    this.kit = kit;
    this.heroLook = heroLook;
    rememberClass(cls);
    try {
      const ring = this.layCamp(camp.art, at, true);
      // The camera stays where it looked till the fade lifts, then glides onto her.
      this.campGlide = { from, start: Infinity };
      // The ring whole again before the camp shows, the hero just left in her place (her idle is in: she was played).
      await Promise.race([ring, new Promise((resolve) => setTimeout(resolve, SWAP_RING_WAIT))]);
      if (this.campGlide) this.campGlide.start = performance.now();
    } finally {
      // Whatever went wrong laying the camp, the black lifts (HOR-2699).
      await this.veil.up(SWAP_UP);
      this.swapping = false;
    }
  }

  /**
   * Talking to one of the camp's people, or opening the stash (HOR-1130), as each does in D2's Rogue Encampment
   * (camp.ts CAMP_ROLES): Charsi's window (her store, her upgrades and buy back), Gheed's (his gamble), the stash chest's
   * (the stash); Kashya says her mercenaries are to come; Akara and Warriv greet the hero.
   */
  private talkInCamp(id: string) {
    const camp = this.camp;
    if (!camp) return;
    camp.talkTo = null;
    this.walkTarget = null;
    this.moving = false;
    if (id === CHRISTMAS_TREE_SPOT) return this.talkToTree();
    const role = CAMP_ROLES[id];
    if (role === 'store') return this.charsiMenu(id);
    if (role === 'gamble') return this.openCampTrade('gamble');
    if (role === 'stash') return this.openCampTrade('stash');
    if (role === 'quests') return this.talkToCain();
    if (role === 'board') return this.openLeaderboard();
    if (role === 'mode') return this.talkToWanderer();
    // Akara speaks of the Search for Cain first, as D2's NPCs speak of their quest (HOR-1634); after a ring she couldn't
    // hand over, her menu comes up all the same (HOR-2391).
    if (role === 'reset') {
      const said = this.akaraSearch();
      if (said === 'done') return;
      if (!said) play(`${voiceOf(id)}.greeting`);
      return this.openAkara();
    }
    play(`${voiceOf(id)}.greeting`);
    if (role === 'hire') return this.openKashya();
  }

  /**
   * The Christmas tree clicked (HOR-9089, quests.ts STOLEN_PRESENTS): with all twelve presents, they're brought to it (a
   * save action, saveActions.ts christmasTree, the server's online, which rolls them), D2's quest chime, the quest done
   * and Krampus's Horns in the hero's inventory; with twelve more, Krampus's Mask the same way (HOR-9177), and with twelve
   * more again Krampus's Lash (HOR-9184), then Krampus's Hide (HOR-9188). Else, while
   * the event runs, the day's present (HOR-9090, the christmasGift save action, christmasGift.ts), once a day. Else it
   * speaks: how many presents are back, or the Rogues' thanks and how many of the twelve more, and that today's present
   * is opened. With no room for what it gives, the hero's "I can't carry anymore".
   */
  private talkToTree() {
    if (hornsOwed(this.save)) return this.treeGives({ kind: 'christmasTree', cls: this.kit.id }, `Quest completed: ${STOLEN_PRESENTS.name}`);
    if (maskOwed(this.save)) return this.treeGives({ kind: 'christmasTree', cls: this.kit.id }, MASK_GIVEN);
    if (lashOwed(this.save)) return this.treeGives({ kind: 'christmasTree', cls: this.kit.id }, LASH_GIVEN);
    if (hideOwed(this.save)) return this.treeGives({ kind: 'christmasTree', cls: this.kit.id }, HIDE_GIVEN);
    const event = christmasOpen(DEBUG.christmas);
    // Every present back, the letter to Diablo waits (HOR-9204): the tree's menu, today's present on it too.
    if (event && letterOpen(this.save)) return this.treeMenu();
    if (event && giftDue(this.save.christmasGift, Date.now())) return this.treeGives({ kind: 'christmasGift', cls: this.kit.id }, GIFT_GIVEN);
    // One banner, so the column doesn't cut the first line short for the second (notices.ts CROWDED_MS).
    const found = presentsFound(this.save);
    const lines: { text: string; rarity: Rarity }[] = [];
    if (hornsGiven(this.save)) {
      lines.push({ text: TREE_THANKS, rarity: 'unique' });
      const more = maskPresents(this.save);
      const lash = lashPresents(this.save);
      const hide = hidePresents(this.save);
      if (!maskGiven(this.save)) {
        if (more > 0 || event) lines.push({ text: maskWaits(more), rarity: 'normal' });
      } else if (!lashGiven(this.save)) {
        if (lash > 0 || event) lines.push({ text: lashWaits(lash), rarity: 'normal' });
      } else if (!hideGiven(this.save) && (hide > 0 || event)) lines.push({ text: hideWaits(hide), rarity: 'normal' });
    } else if (found > 0 || !event) lines.push({ text: treeWaits(found), rarity: 'normal' });
    if (this.save.christmas?.letter) lines.push({ text: LETTER_SENT, rarity: 'normal' });
    if (event) lines.push({ text: GIFT_TAKEN, rarity: 'normal' });
    this.hud.bannerTones(lines, { key: 'tree' });
  }

  /**
   * The tree's menu while the letter to Diablo waits (HOR-9204, christmasLetter.ts): today's present while it's due, and
   * Write to Diablo, as D2 lists an NPC's lines over her head.
   */
  private treeMenu() {
    const rows: NpcMenuRow[] = [];
    if (giftDue(this.save.christmasGift, Date.now())) {
      rows.push({ label: OPEN_PRESENT, run: () => (this.closeTreeMenu(), this.treeGives({ kind: 'christmasGift', cls: this.kit.id }, GIFT_GIVEN)) });
    }
    rows.push({ label: WRITE_TO_DIABLO, run: () => this.writeLetter() });
    this.showTreeMenu(rows);
  }

  /**
   * The letter (HOR-9204): its words over the camp, and its six wishes over the tree. A wish that gives at once takes a
   * second click (`armed`), as the letter is written once; a skiller asks its tree first, a temper its item and line.
   */
  private writeLetter(armed: string | null = null) {
    const cls = this.kit.id;
    const rows = WISHES.map((wish): NpcMenuRow => {
      const { label, note } = WISH_LABELS[wish];
      if (wish === 'skiller') return { label, note: { text: note, color: 'gold' }, run: () => this.letterTrees() };
      if (wish === 'temper') return { label, note: { text: note, color: 'gold' }, run: () => this.letterItems() };
      return this.letterRow(label, note, wish, armed, () => this.writeLetter(wish), { kind: 'christmasLetter', cls, wish });
    });
    this.showTreeMenu(rows, LETTER_LINES.map((text, i) => ({ text, color: i === 0 ? 'gold' : 'white' })));
  }

  /** A line of the letter that sends it on its second click: the first arms it (`key`), and says it's once. */
  private letterRow(label: string, note: string | null, key: string, armed: string | null, arm: () => void, action: Extract<ActionBody, { kind: 'christmasLetter' }>): NpcMenuRow {
    const ready = armed === key;
    return {
      label,
      ...(ready ? { note: { text: LETTER_AGAIN, color: 'red' as const } } : note ? { note: { text: note, color: 'gold' as const } } : {}),
      run: () => (ready ? this.sendLetter(action) : arm()),
    };
  }

  /** The skiller wish's trees, the hero's class's three. */
  private letterTrees(armed: string | null = null) {
    const cls = this.kit.id;
    const rows = SKILL_PAGES.map((page) => this.letterRow(treeName(cls, page), CLASS_TREES[cls].only, `tree${page}`, armed, () => this.letterTrees(`tree${page}`), { kind: 'christmasLetter', cls, wish: 'skiller', page }));
    this.showTreeMenu(rows, [{ text: WISH_LABELS.skiller.label, color: 'gold' }]);
  }

  /** What the temper wish may raise: what the hero wears that the Forge would temper now, under its cap. */
  private letterTemperable() {
    const cls = this.kit.id;
    const level = this.world.player.level ?? 1;
    return Object.values(this.equippedOf(cls))
      .filter((item): item is Item => !!item)
      .map((item) => ({ item, view: anvilView(item, 0, cls, level) }))
      .filter(({ view }) => view.temper.open);
  }

  /** The temper wish's items; with none, why. */
  private letterItems() {
    const items = this.letterTemperable();
    if (!items.length) {
      this.hud.banner(NOTHING_TO_TEMPER, 'normal', { key: 'tree' });
      return this.writeLetter();
    }
    const rows = items.map(({ item, view }): NpcMenuRow => ({
      label: item.name,
      note: { text: `Tempered ${view.held}/${view.most}`, color: 'gold' },
      run: () => this.letterLines(item.id),
    }));
    this.showTreeMenu(rows, [{ text: PICK_ITEM, color: 'gold' }]);
  }

  /** The temper wish's lines on item `id`, the ones the Forge raises. */
  private letterLines(id: string, armed: string | null = null) {
    const cls = this.kit.id;
    const found = this.letterTemperable().find(({ item }) => item.id === id);
    if (!found) return this.letterItems();
    const rows = found.view.lines
      .filter((line) => line.lit && line.key)
      .map((line) => this.letterRow(line.text, line.held ? `Tempered ${line.held}` : null, line.key!, armed, () => this.letterLines(id, line.key!), { kind: 'christmasLetter', cls, wish: 'temper', item: id, line: line.key! }));
    this.showTreeMenu(rows, [{ text: found.item.name, color: 'gold' }, { text: PICK_LINE, color: 'white' }]);
  }

  /** The letter signed and burned (HOR-9204): Diablo's answer, the Hellforge's flare, and what he gave. */
  private sendLetter(action: Extract<ActionBody, { kind: 'christmasLetter' }>) {
    const result = this.act(action, () => this.sendLetter(action));
    if (!result.ok && result.error === 'pending') return;
    this.closeTreeMenu();
    if (!result.ok) {
      if (result.error === 'room') {
        speak(this.kit.id, 'inventoryFull');
        this.hud.banner("I can't carry anymore.", 'normal', { key: 'tree' });
      }
      return;
    }
    play('forge.hellforge');
    play('diablo.yell', { delay: 0.6 });
    const lines: { text: string; rarity: Rarity }[] = [{ text: DIABLO_ANSWERS, rarity: 'unique' }];
    const wish: Wish = action.wish;
    const item = result.done.item;
    if (wish === 'temper' && item) {
      lines.push({ text: item.name, rarity: item.rarity === 'unique' ? 'unique' : item.rarity === 'set' ? 'set' : item.rarity === 'rare' ? 'rare' : 'normal' });
      // The line it raised, as the anvil words it now (forgeView.ts anvilView).
      const raised = anvilView(item, 0, this.kit.id, this.world.player.level ?? 1).lines.find((l) => l.key === action.line);
      if (raised) lines.push({ text: raised.text, rarity: 'magic' });
    }
    else if (wish === 'skiller' && item) lines.push({ text: item.name, rarity: 'magic' });
    else if (wish === 'soj' && item) lines.push({ text: item.name, rarity: 'unique' });
    else lines.push({ text: WISH_LABELS[wish].label, rarity: 'normal' });
    if (item && wish !== 'essences' && wish !== 'craft') itemSound(item.base);
    this.hud.bannerTones(lines, { key: 'tree', ms: 8000 });
  }

  /** A menu of `rows` over the camp's Christmas tree, as showCampMenu's over a person. */
  private showTreeMenu(rows: NpcMenuRow[], heading: { text: string; color: TextColor }[] = []) {
    const tree = this.christmasTree;
    if (!tree || !this.camp) return;
    const close = () => {
      if (this.camp) this.state = 'camp';
    };
    const { x, y } = this.layer.position;
    const rect = this.app.canvas.getBoundingClientRect();
    const k = rect.width / this.app.screen.width;
    const at = { x: rect.left + (x + tree.x * this.scale) * k, y: rect.top + (y + (tree.y + TREE_MENU_ABOVE) * this.scale) * k };
    this.state = 'town';
    this.walkTarget = null;
    if (!this.hud.showNpcMenu(at, rows, close, heading, true)) close();
  }

  private closeTreeMenu() {
    this.hud.hideNpcMenu();
    if (this.camp) this.state = 'camp';
  }

  /** What the tree gives, as its save action `action` (the Horns, the day's present): its line, the item's name and sound. */
  private treeGives(action: { kind: 'christmasTree' | 'christmasGift'; cls: ClassName }, line: string) {
    const result = this.act(action, () => this.talkToTree());
    if (!result.ok) {
      if (result.error === 'room') {
        speak(this.kit.id, 'inventoryFull');
        this.hud.banner("I can't carry anymore.", 'normal', { key: 'tree' });
      }
      return;
    }
    const quest = action.kind === 'christmasTree';
    if (quest) play('quest.done');
    const lines: { text: string; rarity: Rarity }[] = [{ text: line, rarity: quest ? 'unique' : 'normal' }];
    const item = result.done.item;
    if (item) {
      itemSound(item.base);
      // A present of Burning Essences says how many (the Forge's count line, translated as it is).
      const name = isEssence(item) && stackCount(item) > 1 ? GIFT_ESSENCES_LINE.replace('#', String(stackCount(item))) : item.name;
      lines.push({ text: name, rarity: item.rarity === 'unique' ? 'unique' : item.rarity === 'rare' ? 'rare' : item.rarity === 'magic' ? 'magic' : 'normal' });
    }
    this.hud.bannerTones(lines, { key: 'tree' });
    if (quest) this.hud.flashQuests(true);
  }

  /**
   * The Dark Wanderer's menu over him (HOR-3538, darkWanderer.ts): the other save's name, then Cancel, as D2 lists an
   * NPC's lines. Going to Hardcore the first time (and on Safari outside a Home Screen app) arms the line first, its
   * warning in red under it, and a second click takes it; where Hardcore can't hold (modeSwitch.ts hardcoreRefusal) the
   * line is greyed with why.
   */
  private talkToWanderer(armed = false) {
    // Online he leads between online Softcore and Hardcore as offline (HOR-7092, moment 29), through the place check:
    // the device's storage isn't what holds the save, so Safari's warning and the storage's refusal don't apply.
    const online = !!onlineHere();
    const line = wandererLine(saveMode(), { beenTo: hardcoreBeenTo(), safari: online ? null : hardcoreWarning() });
    const refused = line.to === 'hardcore' && !online ? hardcoreRefusal() : null;
    const warned = line.warning.length > 0;
    const row: NpcMenuRow = {
      label: line.label,
      run: () => (warned && !armed ? this.talkToWanderer(true) : void this.leaveByWanderer(line.to)),
    };
    if (refused) {
      row.note = { text: refused, color: 'red' };
      row.disabled = true;
    } else if (armed && warned) {
      row.note = { text: AGAIN_MODE, color: 'red' };
      row.more = line.warning.map((text) => ({ text, color: 'red' as const }));
    }
    this.showCampMenu(DARK_WANDERER.id, [row]);
  }

  /**
   * The Dark Wanderer takes her to `to`'s camp (HOR-3538): his menu goes, he walks off into the dark in his one
   * walk while the camp holds still (as for a swap of heroes, `swapping`), the camp fades, and the switch writes the save
   * and reloads into the other camp (switchMode). Should the switch fail after all, the camp comes back with why.
   */
  private async leaveByWanderer(to: SaveMode) {
    const camp = this.camp;
    if (!camp || this.swapping) return;
    this.hud.hideNpcMenu();
    this.state = 'camp';
    this.swapping = true;
    this.walkTarget = null;
    camp.talkTo = null;
    camp.waypoint.cancel();
    const wanderer = camp.view.npc(DARK_WANDERER.id);
    const walk = camp.art.wanderer?.WL;
    // monstats.txt's Velocity, subtiles a second along the floor's axis he walks: (16, 8) on the screen a subtile.
    if (wanderer && walk) wanderer.walkOff(walk, (walk.velocity ?? 2) * SimMath.hypot(16, 8), DARK_WANDERER.leave);
    // Into Hardcore, Diablo's warning as he goes (the owner, 27 Oct): the camp fades as it ends, and the page reloads only
    // then, as the click that took her there is what lets it sound (a page reloaded plays nothing till its first click).
    const warning = to === 'hardcore' ? diabloWarns() : null;
    await new Promise((resolve) => setTimeout(resolve, Math.max(WANDERER_WALK, (warning ?? 0) - WANDERER_FADE) * 1000));
    await this.veil.down(WANDERER_FADE);
    const answer = this.camp === camp ? (onlineHere() ? await this.onlineSwitch(to) : this.switchMode(to, true)) : 'here';
    if (answer === 'switching') return;
    this.swapping = false;
    // He stands back by the fire as the camp is laid again, and the camp says why.
    if (this.camp === camp) this.layCamp(camp.art, { x: this.world.player.x, y: this.world.player.y }, true);
    await this.veil.up(SWAP_UP);
    if (typeof answer === 'object') this.hud.banner('refused' in answer ? answer.refused : answer.warning, 'normal');
  }

  /**
   * Online, the Wanderer's way to the other mode (HOR-7092): a place online first, then a reload into its online camp;
   * past the cap, or with no answer, the camp says to pick it under PLAY ONLINE, where the queue is.
   */
  private async onlineSwitch(to: SaveMode): Promise<'switching' | { refused: string }> {
    const page = onlineHere();
    if (!page) return { refused: MODE_LINE };
    const answer = await page.client.place();
    if ((answer.status === 200 && answer.body.in) || answer.status === 404) {
      enterOnline(to);
      return 'switching';
    }
    return { refused: MODE_LINE };
  }

  /** The Training Ground online, the first time: it keeps nothing, so it plays as offline (moment 27). */
  private trainingOnline() {
    try {
      if (localStorage.getItem('d2s:online-training')) return;
      localStorage.setItem('d2s:online-training', '1');
    } catch {
      return;
    }
    this.hud.banner(TRAINING_ONLINE, 'normal', { key: 'online-training', ms: 6000 });
  }

  /**
   * The leaderboard's book (HOR-2716, leaderboardScreen.ts): D2's ladder window in the middle of the screen, its tabs
   * the boards, a run's row opening its hero on the character screen, read only. Without the ladder art, nothing.
   */
  private openLeaderboard() {
    const camp = this.camp;
    // Online's alone (HOR-7493): offline play has no leaderboard, and lays no book to open.
    const online = onlineHere();
    if (!camp || !online) return;
    this.walkTarget = null;
    this.moving = false;
    this.leaderboard ??= new LeaderboardScreen(
      {
        save: () => this.save,
        writeSave: () => void writeSave(this.save),
        show: (draw, back, closed) => this.hud.showLeaderboard(this.camp?.art.manifest.ladder ?? null, draw, back, closed),
        inspect: (run, back) => this.inspectRun(run, back),
        closed: () => {
          if (this.camp) this.state = 'camp';
        },
        heroClass: () => this.kit.id === 'warlock' ? null : this.kit.id,
        // The online boards (HOR-7091), and its You tab names the account.
        online: onlineBook(online),
      },
      camp.art.manifest.ladder ?? null,
    );
    this.state = 'town';
    if (!this.leaderboard.open()) this.state = 'camp';
  }

  /**
   * A leaderboard run's hero on the character screen (HOR-2716, leaderboardInspect.ts), read only; `back` to the board.
   * Her mercenary, when the run carries him, on D2's hireling panel in her stats' place (`merc`): the Mercenary button,
   * O or a phone's tab opens it, O, C or its close goes back to her.
   */
  private inspectRun(run: StoredRun, back: () => void, merc = false, set: SetNumber = 1) {
    if (!this.camp) return;
    this.state = 'character';
    this.characterReturn = 'camp';
    this.mercOpen = false;
    // Not her own screen (HOR-5812): kept from her last one, W swapped her own set and opened her screen over this one.
    // An inspected hero is read only, so W never touches the viewer's gear here: it shows her other set (HOR-9007).
    this.characterOf = null;
    this.inspected = { run, back, merc, set };
    // The tabs lit by her set while she shows (the view's), and by the viewer's own again as she closes (syncWeaponSet).
    this.weaponSetShown = '';
    const hers = inspectView(run, this.characterView(false, this.kit.id), set);
    const actions = inspectActions(() => {
      if (!this.camp) return;
      this.inspected = null;
      this.state = 'town';
      back();
      this.syncWeaponSet();
    });
    const his = inspectMerc(run);
    if (!his) return this.showCharacter(hers, actions);
    if (!merc) return this.showCharacter({ ...hers, inspect: { ...hers.inspect!, merc: () => this.inspectRun(run, back, true, set) } }, actions);
    const { view, wearer } = his;
    const none = () => {};
    const portrait = this.hirelings?.types[view.type]?.portrait;
    this.showCharacter({ ...hers, wearer }, actions, {
      panel: inspectMercPanel(run, view, portrait),
      doll: { doll: mercDoll(mercOwner(view.type), view.type, view.worn as Equipped, view.base), equipped: view.worn as Equipped, level: view.level, actions: { pickUp: none, unequip: none, wear: none } },
      back: () => this.inspectRun(run, back, false, set),
    });
  }

  /** The leaderboard hero on the character screen (inspectRun), while she shows: her run, her way back, the panel and set shown. */
  private inspected: { run: StoredRun; back: () => void; merc: boolean; set: SetNumber } | null = null;

  /** Her screen while it shows (HOR-9007): `inspected`, null once the viewer's own screen or anything else took its place. */
  private inspecting() {
    return this.state === 'character' && !this.characterOf ? this.inspected : null;
  }

  /**
   * Kashya's menu over her (HOR-1680, hire.ts): Hire, which turns it into her hire list, and Resurrect while the class's
   * mercenary is dead, at its price; Cancel, as D2's captains list them.
   */
  private openKashya() {
    const kit = this.kit;
    const merc = activeMerc(this.save, kit.id);
    const rows: NpcMenuRow[] = [{ label: 'Hire', run: () => this.openHireList() }];
    if (merc?.record.dead) {
      const price = resurrectPrice(this.campMercLevel(merc.type));
      const affordable = this.save.gold >= price;
      rows.push({
        label: 'Resurrect',
        note: { text: `${mercName(merc.type, merc.record.name)} · ${wholeNumber(price)} gold`, color: affordable ? 'gold' : 'grey' },
        disabled: !affordable,
        run: () => {
          if (!this.act({ kind: 'resurrectMerc', cls: kit.id }).ok) return this.openKashya();
          this.hud.hideNpcMenu();
          this.state = 'camp';
          play('kashya.greeting');
          this.hud.banner(`${mercName(merc.type, merc.record.name)} fights for you again`, 'unique');
        },
      });
    }
    this.showCampMenu('kashya', rows);
  }

  /**
   * Kashya's hire list (HOR-1680): for each type open to the save, the one of it the class keeps waiting with her (free to
   * take back), and a new one by D2's name, rolled anew after each of its runs, at his price. A new one of a type the
   * class keeps replaces that one: on a second click, as it can't be undone.
   */
  private openHireList(armed: MercType | null = null) {
    const kit = this.kit;
    const cls = kit.id;
    const mercs = this.save.mercs?.[cls];
    const rows: NpcMenuRow[] = [];
    // The Christmas event's Frost Grump (HOR-9101) is offered only while it runs; one the class hired stays its own.
    const christmas = christmasOpen(DEBUG.christmas);
    for (const type of MERC_TYPES) {
      const kept = mercs?.hired[type];
      const open = hireable(this.save, type, christmas);
      if (!open && !(kept && BUILT.includes(type))) continue;
      const level = this.campMercLevel(type);
      if (kept && mercs?.active !== type) {
        rows.push({
          label: mercName(type, kept.name),
          note: { text: `${MERC_TYPE_NAMES[type]} · yours · free`, color: 'gold' },
          run: () => {
            if (this.act({ kind: 'takeBack', cls, type }).ok) this.hired(type);
          },
        });
      }
      if (!open) continue;
      const name = this.hireName(cls, type);
      const price = hirePrice(this.save, cls, type);
      const affordable = this.save.gold >= price;
      // Greiz's, Asheara's and Qual-Kehk's men come from their towns, and say so (§1); the Frost Grump that he's the
      // event's (HOR-9101 §6).
      const sentBy = SENT_BY[type];
      const priced = [MERC_TYPE_NAMES[type], ...(sentBy ? [`Sent by ${sentBy}`] : []), ...(EVENT_ONLY.has(type) ? [EVENT_HIRE] : []), `Level ${level}`, price ? `${wholeNumber(price)} gold` : 'free'].join(' · ');
      rows.push({
        label: mercName(type, name),
        // He leaves, and hands back what he wore (HOR-2347): it goes to the hero's inventory or stash, never with him.
        note: armed === type && kept ? { text: `${AGAIN_HIRE}: ${leaves(mercName(type, kept.name), gearOf(kept).length > 0)}`, color: 'red' } : { text: priced, color: affordable ? 'gold' : 'grey' },
        disabled: !affordable,
        run: () => {
          if (kept && armed !== type) return this.openHireList(type);
          const r = this.act({ kind: 'hire', cls, type, name });
          if (!r.ok) return this.openHireList();
          this.hireNames.delete(`${cls}/${type}`);
          this.hired(type);
          if (kept && r.done.kept) this.hud.banner(GEAR_KEPT[r.done.kept](mercName(type, kept.name)), 'normal');
        },
      });
    }
    this.showCampMenu('kashya', rows);
  }

  /** `type` fights for the class now (an action, written): Kashya's menu closed, the camp told. */
  private hired(type: MercType) {
    this.hud.hideNpcMenu();
    this.state = 'camp';
    play('kashya.greeting');
    const merc = activeMerc(this.save, this.kit.id);
    if (merc) this.hud.banner(`${mercName(type, merc.record.name)} will fight for you`, 'unique');
  }

  /** The name a new `type` is offered under to `cls` at Kashya's: rolled once a stay, anew after each of its runs. */
  private hireName(cls: ClassName, type: MercType) {
    const key = `${cls}/${type}`;
    let name = this.hireNames.get(key);
    if (name === undefined) this.hireNames.set(key, (name = Math.floor(cosmeticRandom() * MERC_NAMES[type])));
    return name;
  }

  /**
   * The camp's portrait of the class's mercenary (HOR-1681): the one fighting for it, at the level he'd fight at with
   * its hero, full of life or fallen; null with none hired.
   */
  private campMerc(): MercStatus | null {
    const merc = activeMerc(this.save, this.kit.id);
    if (!merc || !BUILT.includes(merc.type)) return null;
    const level = this.campMercLevel(merc.type);
    // His pool as the run will bring him (HOR-2125) on its difficulty (HOR-2224), with Charsi's wares (HOR-2544): the one his panel reads.
    const { life, maxLife } = mercLife(null, merc.type, level, { ...merc.record, wares: mercWares(this.save) }, { difficulty: this.difficulty });
    const dead = !!merc.record.dead;
    const joinsAt = nextHeroLevel(this.save, this.kit.id) < HIRE_LEVEL[merc.type] ? HIRE_LEVEL[merc.type] : null;
    const auras = mercActiveAuras(merc.type, level, merc.record.picks, merc.record.worn, mercWares(this.save));
    const auraLines = auras.map((aura) => {
      const parts = [tr('Lv'), String(aura.d2Level ?? aura.level), tr(aura.name)];
      if (aura.source === 'gear') parts.push(tr('(Gear)'));
      return parts.join(' ');
    });
    return { type: merc.type, name: mercName(merc.type, merc.record.name), level, life, maxLife, joinsAt, dead, hpText: `${Math.ceil(life)} / ${Math.ceil(maxLife)}`, auraLines };
  }

  /**
   * The level a `type` fights at next for the class (HOR-2113, meta.ts nextMercLevel): its camp hero's, the furthest
   * of the class's (HOR-2245), from his type's hire level. Kashya's prices go by it, as the smiths' by the run's.
   */
  private campMercLevel(type: MercType) {
    return nextMercLevel(this.save, this.kit.id, type);
  }

  /** A menu of `rows` over the camp's `id` (Akara's, Kashya's), as D2 lists an NPC's lines over her head. */
  private showCampMenu(id: string, rows: NpcMenuRow[]) {
    const person = this.camp?.view.npc(id);
    if (!person) return;
    const close = () => {
      if (this.camp) this.state = 'camp';
    };
    const { x, y } = this.layer.position;
    const rect = this.app.canvas.getBoundingClientRect();
    const k = rect.width / this.app.screen.width;
    const at = { x: rect.left + (x + person.x * this.scale) * k, y: rect.top + (y + (person.y - person.height - 8) * this.scale) * k };
    this.state = 'town';
    this.walkTarget = null;
    if (!this.hud.showNpcMenu(at, rows, close)) close();
  }

  /**
   * Akara's word of the Search for Cain (HOR-1634, cainSearch.ts akaraWord), before her menu: her thanks and the ring she
   * owes, as the room allows (one with none waits with her, and the hero can't carry it); the Scroll of Inifuss taken
   * and the Key to the Cairn Stones given back; or the quest, the first time she's clicked on the camp's difficulty.
   * Each in her own D2 line. 'done' if she had one: her menu waits for the next click; 'menu' after a ring she couldn't
   * hand over (a full inventory, HOR-2391): her menu follows on this click, the ring still owed; null with none.
   */
  private akaraSearch(): 'done' | 'menu' | null {
    const cls = this.kit.id;
    if (!akaraWord(this.save, cls)) return null;
    const akara = this.camp?.view.npc('akara');
    // A save action (HOR-7599, saveActions.ts akaraSearch): her ring rolled from its seed, the server's online, where it
    // waits for it ('pending', then this again); written as any action is.
    const r = this.act({ kind: 'akaraSearch', cls }, () => {
      // Her menu follows a ring she couldn't hand over (HOR-2391), as on the click that asked.
      if (this.akaraSearch() === 'menu') this.openAkara();
    });
    if (!r.ok) return 'done';
    const { search: word, given = [], waiting = [] } = r.done;
    if (word === 'ring') {
      play('akara.q4Success');
      akara?.say(AKARA_THANKS);
      if (given.length) {
        itemSound('Ring');
        for (const ring of given) this.hud.banner(ring.name, ring.rarity === 'rare' ? 'rare' : 'magic');
      }
      if (waiting.length) {
        speak(cls, 'inventoryFull');
        this.hud.banner("I can't carry anymore.", 'normal');
      }
      // None handed over (a full inventory): her menu follows, the ring still owed (HOR-2391).
      return menuAfterRings({ given, waiting }) ? 'menu' : 'done';
    }
    if (word === 'translate') {
      play('akara.q4Instructions');
      akara?.say(AKARA_KEY);
      if (r.done.item) this.hud.banner(r.done.item.name, 'unique');
      return 'done';
    }
    play('akara.q4Init');
    akara?.say(AKARA_ASKS);
    return 'done';
  }

  /**
   * Akara's menu over her (HOR-1127, HOR-1133, HOR-2240, HOR-2277), as akaraMenu.ts lays it: a re-draft of the class's
   * hero's skills, free once for each difficulty she has beaten (meta.ts freeReset), else meta.ts resetPrice's gold, one already
   * reset re-drafting on (HOR-1335); her stats-only reset at the same price, every stat point placed back to spend and
   * her skills kept (HOR-8314, meta.ts resetHeroStats); her start over at level 1 (meta.ts restartHero), free, the glow earned from level 99
   * (HOR-2278); and her earlier heroes, a list to swap one back in (meta.ts swapRetired). Each that can't be undone on a
   * second click that says what happens. The re-draft and the start over are there once she has a bank (her first
   * Baal), a run of hers saved or not (HOR-2387): the re-draft resets the run too and re-drafts it where she stands
   * (meta.ts resetHero, redraftKept), and a start over or a swap ends it first, said on its second click (meta.ts
   * endHeroRun, as the waypoint's new start ends it), so nothing carries her old build back (HOR-2241). Only the hero's
   * own run: a retired copy's playing out isn't hers. With nothing to offer, Akara only greets the hero.
   */
  private openAkara(armed: AkaraKey | null = null, page: 'main' | 'earlier' = 'main') {
    const camp = this.camp;
    const akara = camp?.view.npc('akara');
    const kit = this.kit;
    const retired = retiredOf(this.save, kit.id);
    const self = campSelf(this.save, kit.id);
    // Her Trade is always there (HOR-3298), so her menu always opens.
    if (!camp || !akara) return;
    // Free too while she's over D2's stat points (meta.ts pointsOver, HOR-3128): an older build's, which it clears.
    const free = !!freeReset(this.save, kit.id) || pointsOver(this.save, kit.id);
    const price = resetPrice(this.save, kit.id);
    const saved = savedRunView(savedRun(this.save, kit.id));
    // What she re-drafts: her saved run where she stands, else her bank (HOR-2387); nothing before her first Baal.
    const drafting = this.redrafting(kit.id, true);
    const owes = drafting?.hero.run.redraft ?? 0;
    const facts: AkaraFacts = {
      name: kit.name,
      level: self?.run.level ?? null,
      bank: drafting && { level: drafting.hero.run.level, redraft: owes, waiting: owes > 0 && redraftRoom(drafting.build()) === 0 },
      free,
      price,
      affordable: free || this.save.gold >= price,
      rise: { step: RESET_PRICE_STEP, cap: RESET_PRICE_CAP },
      // The stats-only reset (HOR-8314): offered with the re-draft, greyed with nothing to give back.
      ...(drafting && { stats: { any: statsToReset(this.save, kit.id), tomes: tomesRead(this.save, kit.id) > 0 } }),
      // The level its end keeps her at, or she starts over from: a tier run banked as it stands (HOR-2607), any other
      // her bank's (HOR-7682).
      saved: saved && { act: `Act ${saved.act}`, where: saved.difficulty, back: standingBank(this.save, kit.id)?.run.level ?? 1 },
      glows: glowing(this.save, kit.id),
      // What a start over shuts (HOR-2393), said on its second click.
      shuts: terrorOf(this.save, kit.id) ? 'terror' : unlockedDifficulties(this.save, kit.id).includes('hell') ? 'hell' : unlockedDifficulties(this.save, kit.id).includes('nightmare') ? 'nightmare' : null,
      retired: retired.map((copy) => ({ level: (copy.run ?? copy.kept)!.run.level, where: retiredWhere(copy) })),
      // Hardcore (HOR-3537): no swap, and a start over retires her for good.
      hardcore: this.save.mode === 'hc',
      // The build from before her last re-draft (HOR-7957), while her bank stands where it left her.
      restore: restorable(this.save, kit.id),
    };
    /** Out of her menu (it holds the camp in 'town'): the camp stands its hero again, now her. */
    const restand = (line: string) => {
      this.hud.hideNpcMenu();
      this.state = 'camp';
      void this.restandHero().then(() => this.hud.banner(line, 'unique'));
    };
    const run = (key: AkaraKey) => {
      if (key === 'earlier') return this.openAkara(null, 'earlier');
      if (key === 'back') return this.openAkara(null, 'main');
      if (key === 'wait') return;
      if (key === 'redraft') return this.redraftKept(undefined, true);
      if (armed !== key) return this.openAkara(key, page);
      if (key === 'reset') {
        // Her bank and her saved run both (HOR-2387), charged once; she re-drafts where she stands.
        if (!this.act({ kind: 'akaraReset', cls: kit.id }).ok) return this.openAkara(null, page);
        return this.handBackThenRedraft(kit.id);
      }
      if (key === 'stats') {
        // Her stat points back on her bank and her saved run (HOR-8314), charged once; her Tomes handed back, then she
        // stands again with them to spend on the character screen.
        if (!this.act({ kind: 'akaraStats', cls: kit.id }).ok) return this.openAkara(null, page);
        // Within a legit hero's points (meta.ts legitMost): an edited save checked again, as the re-draft's end checks it
        // (HOR-2926). Offline: the online save is the server's record.
        if (!onlineHere() && legitAgain(this.save)) writeSave(this.save);
        return this.handBackThenStand(kit.id, () => restand(STATS_DONE));
      }
      if (key === 'restore') {
        // The build from before her last re-draft (HOR-7957): free, her bank's and her saved run's where it's the one
        // the re-draft reset; the camp stands her again with it.
        const r = this.act({ kind: 'restoreBuild', cls: kit.id });
        if (!r.ok) return this.openAkara(null, page);
        this.world.player.skillMods = skillModsOf(this.save, kit.id);
        return restand(RESTORED);
      }
      // A start over or a swap replaces her: her saved run ends first (HOR-2387), as the waypoint's new start ends it,
      // in the same action (saveActions.ts akaraRestart, akaraSwap): refused, her run stays as it was.
      if (key === 'restart') {
        if (!facts.bank || !this.act({ kind: 'akaraRestart', cls: kit.id }).ok) return this.openAkara(null, page);
        return restand(`Your ${kit.name} starts again at level 1`);
      }
      const index = Number(key.slice('retired:'.length));
      const level = facts.retired[index]?.level;
      if (!this.act({ kind: 'akaraSwap', cls: kit.id, index }).ok) return this.openAkara(null, page);
      restand(`Your level-${level} ${kit.name} is your hero again`);
    };
    const rows: NpcMenuRow[] = akaraLines(facts, page, armed).map((line) => ({
      label: line.label,
      ...(line.notes[0] && { note: line.notes[0] }),
      ...(line.notes.length > 1 && { more: line.notes.slice(1) }),
      disabled: line.disabled,
      run: () => run(line.key),
    }));
    // D2's Trade first (HOR-3298): her potions for the next run's belt.
    if (page === 'main') rows.unshift({ label: AKARA_TRADE.label, note: { text: AKARA_TRADE.note, color: 'grey' }, run: () => this.openAkaraTrade() });
    this.showCampMenu('akara', rows);
  }

  /** Akara's Trade (HOR-3298): her window beside the hero's inventory, her potions on its panel, as Gheed's has his gamble. */
  private openAkaraTrade() {
    this.hud.hideNpcMenu();
    this.openCampTrade('akara');
  }

  /**
   * The kept hero for `start` re-drafts her picks (HOR-1127), on the level-up screen over the camp: the level-up's own
   * cards (redraftChoices: shared passives too, no attribute points, which came back to spend), each taking what it
   * offers to its max (HOR-2066: some 10-16 screens for a kept hero, not 80), Reroll, Skip and Banish as ever,
   * in her start's slots and drawn as for its difficulty (HOR-2066: Nightmare's 8 and 8 for a hero kept at Normal's
   * Baal, not Normal's 6). Nothing evolves unpicked (applyRedraft): a base she maxes beside its catalyst comes as an
   * evolution card of its own, which she takes or not (HOR-2302, redraftChoices): passed over, it waits for her last
   * hand. That last hand, of evolutions alone, has Done in Skip's place, and a hand with nothing to offer ends the re-draft (HOR-2301: an empty screen held her there).
   * Each card taken is written into the kept hero at once, so a closed tab goes on from there; `then` once she's done
   * (a run the waypoint was starting).
   * Every pick she held is placed (HOR-1335): a card counts what the build holds more (applyRedraft, so a respec card
   * costs none), Skip draws again as Reroll does rather than throwing a card's levels away, and the cards never leave
   * the build too little room for the rest (redraftChoices). What still has nowhere to go (a respecced skill's banked
   * levels her old build held past its max, HOR-1376) stays owed, said so, and comes once her next difficulty's slots open.
   * While she re-drafts, the HUD's skills, the tree's levels and the slots are her re-draft's, and the cards go on a hero
   * of her own, not the camp's (HOR-2066): the camp's hero stood as she was before Akara reset her, so the tree showed
   * her old evolutions as still hers. Done, the camp stands its hero again (restandHero), as she now is.
   * `onRun` (Akara's, HOR-2387): with a run of hers saved it's that run she re-drafts, where she stands, in its own
   * difficulty's slots, written back to it, so CONTINUE plays the new build; her bank re-drafts its own owed picks before
   * a run next starts from it (the waypoint's, `onRun` false), in the slots of the difficulty that start plays, `bound`
   * (HOR-4717: a Nightmare start was asked for Hell's).
   */
  private redraftKept(then?: () => void, onRun = false, bound?: Difficulty) {
    this.hud.hideNpcMenu();
    const kit = this.kit;
    const cls = kit.id;
    const drafting = this.redrafting(cls, onRun, bound);
    if (!drafting || !this.camp) return then?.();
    // Online (HOR-7599): the same re-draft, each hand and card the account object's (redraftOnline).
    if (onlineHere()) return this.redraftOnline(then, onRun, bound);
    const { hero, playing: difficulty } = drafting;
    const build = drafting.build();
    let owed = hero.run.redraft ?? 0;
    // Her own hero for the cards' passives and +1 to a tree (applyChoice), so the camp's isn't changed under it.
    const world: World = { ...this.world, player: this.makePlayer(new HeroView(), cls) };
    const shown = this.build;
    this.build = build;
    // The HUD hers before her first hand: the tree's levels are the frame's last.
    this.render();
    const write = () => {
      // Her Reroll, Skip and Banish here, and the cards banished, hold for this re-draft alone (HOR-1405, HOR-1561), but
      // an evolution's ban, which holds until her next re-draft (HOR-4139, HOR-4849, redraftWritten).
      drafting.keep(redraftWritten(hero, build, owed));
      writeSave(this.save);
    };
    const done = () => {
      // Re-drafted as a legit hero (HOR-2926): an edited save checked again, and sealed afresh as it's written.
      legitAgain(this.save);
      // The skill modifier points on what she no longer holds come back to place again (HOR-2907).
      const freed = freeUnheldMods(this.save, cls, [...build.skills.map((s) => s.id), ...Object.keys(build.passives)]);
      if (freed > 0) this.world.player.skillMods = skillModsOf(this.save, cls);
      write();
      this.build = shown;
      this.state = this.camp ? 'camp' : this.state;
      const line = (): [string, 'normal' | 'unique'] => (owed > 0 ? [`${owed} levels wait for a free slot`, 'normal'] : ['Your hero is drafted anew', 'unique']);
      const say = () => {
        this.hud.banner(...line());
        if (freed > 0) this.hud.banner(`${freed} Skill Modifier Points on skills no longer drafted are free again`, 'normal');
      };
      if (then) {
        say();
        return then();
      }
      void this.restandHero().then(() => {
        say();
        // Her attribute picks came back as points (resetSnapshot), placed on the camp's character screen (HOR-2900).
        const points = campSelf(this.save, cls)?.build.unspent ?? 0;
        if (points > 0) this.hud.banner(TOUCH ? `${points} stat points to place on the character screen` : `${points} stat points to place on the character screen${keyNote('character')}`, 'normal');
      });
    };
    // The evolutions she took another card over: they wait for her last hand, the draw's three cards hers meanwhile.
    const passed = new Set<string>();
    const draw = () => redraftChoices(build, owed, difficulty, passed);
    const offer = () => {
      let choices = draw();
      if (choices.length === 0) return done();
      this.state = 'levelUp';
      const show = () => {
        // A hand gone empty (her banishes took the last of it) ends her re-draft, as offer's does.
        if (choices.length === 0) {
          this.hud.closeLevelUp();
          return done();
        }
        this.classArt.want(choices.flatMap(({ choice: c }) => (c.type === 'skill' || c.type === 'respec' || c.type === 'evolve' ? [c.id] : [])));
        // Evolutions alone: nothing left to place, or nothing she hasn't banished. Done keeps the bases ready for a chest.
        const last = choices.every(({ choice }) => choice.type === 'evolve');
        const views = choices.map(({ choice, levels }) => describeRedraft(choice, levels, build, world.player));
        const best = bestWishlistChoice(views, loadWishlist(cls));
        this.showLevelUp(
          views,
          build,
          {
            pick: (i) => {
              // Passed over: an evolution beside the card she took, unless that was an evolution too.
              if (choices[i].choice.type !== 'evolve') for (const { choice } of choices) if (choice.type === 'evolve') passed.add(choiceKey(choice));
              owed -= applyRedraft(build, world, choices[i].choice, choices[i].levels).placed;
              write();
              offer();
            },
            reroll: () => {
              build.rerolls--;
              choices = draw();
              write();
              show();
            },
            // A new hand, as Reroll: the levels stay to place (HOR-1335), where Skip threw a card's away.
            skip: () => {
              build.skips--;
              choices = draw();
              write();
              show();
            },
            banish: (i) => {
              build.banishes--;
              build.banished.add(choiceKey(choices[i].choice));
              choices = draw();
              write();
              show();
            },
            ...(last && { done }),
            redraft: true,
            auto: {
              on: redraftAutoPickOn(),
              best,
              toggle: (on) => setRedraftAutoPick(on),
              delayMs: 350,
            },
          },
          offerStatus(build, choices.map(({ choice }) => choice)),
        );
      };
      show();
    };
    this.hud.banner(`Re-draft: ${owed} levels to place`, 'normal');
    offer();
  }

  /**
   * redraftKept on an online page (HOR-7599, option B): the account object holds the re-draft open (redraftSteps.ts), so
   * its hands are the server's seeds' and a reload goes on from the hand it left. Opened here (`redraftOpen`), or taken up
   * where one of this hero's is open already (a reload: onlineCampArrived); each card, Reroll, Skip, Banish and Done is an
   * action whose answer is the next hand, the screens offline's own. `then` as redraftKept's.
   */
  private redraftOnline(then: (() => void) | undefined, onRun: boolean, bound: Difficulty | undefined) {
    const page = onlineHere();
    if (!page) return then?.();
    this.hud.hideNpcMenu();
    const cls = this.kit.id;
    // Her own hero for the cards' passives and +1 to a tree, as offline's: the camp's isn't changed under it.
    const draft: Drafting = { world: { ...this.world, player: this.makePlayer(new HeroView(), cls) } as World, shown: this.build, then, onRun, bound };
    const held = page.sync.redrafts[cls];
    const opened: ActionResult | null = held ? null : this.act({ kind: 'redraftOpen', cls, onRun, bound: bound ?? null }, () => this.redraftOnline(then, onRun, bound));
    if (opened && !opened.ok) return opened.error === 'pending' ? undefined : then?.();
    const open = opened ? opened.done.redraft : held;
    const shown = open && redraftShown(this.save, open);
    // The HUD hers and the levels to place before her first hand, as offline's (a reload's too).
    if (shown) {
      this.build = shown.build;
      this.render();
      this.hud.banner(`Re-draft: ${shown.owed} levels to place`, 'normal');
    }
    if (!opened) return this.redraftHand(held!, { ...draft, onRun: held!.onRun, bound: held!.bound ?? undefined });
    this.redraftNext(opened, cls, draft);
  }

  /** A re-draft step's answer online (HOR-7599): its next hand, or its end. */
  private redraftNext(result: ActionResult, cls: ClassName, draft: Drafting) {
    if (!result.ok) return;
    const open = result.done.redraft;
    if (open) return this.redraftHand(open, draft);
    this.redraftEnded(cls, result.done.count ?? 0, draft);
  }

  /** The online re-draft's hand on the screen now (redraftHand), till the next is shown or the re-draft ends. */
  private redraftShowing: object | null = null;

  /** The open re-draft's hand on the level-up screen (HOR-7599), as redraftKept's `show`: each choice sent as an action. */
  private redraftHand(open: OpenRedraft, draft: Drafting) {
    const shown = redraftShown(this.save, open);
    if (!shown) return this.redraftEnded(open.cls, 0, draft);
    const showing = (this.redraftShowing = {});
    const { build } = shown;
    this.build = build;
    this.state = 'levelUp';
    const hand = open.hand;
    this.classArt.want(hand.flatMap(({ choice: c }) => (c.type === 'skill' || c.type === 'respec' || c.type === 'evolve' ? [c.id] : [])));
    // Evolutions alone: Done keeps the bases ready for a chest.
    const last = hand.every(({ choice }) => choice.type === 'evolve');
    const views = hand.map(({ choice, levels }) => describeRedraft(choice, levels, build, draft.world.player));
    const cls = open.cls;
    const rolling = !!onlineHere()?.sync.rolling;
    const best = bestWishlistChoice(views, loadWishlist(cls));
    // Sent; a hand drawn waits for the server's seed ('pending'), then the same step runs again and commits. Refused (the
    // honest game sends none), the hand stays up.
    const step = (body: ActionBody, picked?: number) => {
      const r = this.act(body, () => step(body, picked));
      if (!r.ok) return r.error === 'pending' ? this.redraftAgainIfLost(showing, cls, draft) : this.redraftHand(open, draft);
      // The card's passives on her own hero, as offline's pick.
      if (picked !== undefined) applyRedraft(build, draft.world, hand[picked].choice, hand[picked].levels);
      this.redraftNext(r, cls, draft);
    };
    this.showLevelUp(
      views,
      build,
      {
        pick: (index) => step({ kind: 'redraftPick', cls, index }, index),
        reroll: () => step({ kind: 'redraftReroll', cls }),
        skip: () => step({ kind: 'redraftSkip', cls }),
        banish: (index) => step({ kind: 'redraftBanish', cls, index }),
        ...(last && { done: () => step({ kind: 'redraftDone', cls }) }),
        redraft: true,
        auto: {
          on: redraftAutoPickOn(),
          best: rolling ? -1 : best,
          toggle: (on) => setRedraftAutoPick(on),
          delayMs: 350,
        },
      },
      offerStatus(build, hand.map(({ choice }) => choice)),
    );
    // A roll already waiting (a reload while the server is answering): re-arm cleanly once it clears, as the next hand
    // arrives, never firing while `sync.rolling` is true.
    if (rolling) {
      const arm = () => {
        if (this.redraftShowing !== showing) return;
        const page = onlineHere();
        if (!page) return;
        if (page.sync.rolling) return void setTimeout(arm, REDRAFT_LOOK_MS);
        const held = page.sync.redrafts[cls];
        if (held) this.redraftHand(held, draft);
        else this.redraftEnded(cls, 0, draft);
      };
      setTimeout(arm, REDRAFT_LOOK_MS);
    }
  }

  /**
   * A re-draft step sent and waiting (HOR-8083): the screen shut its cards as it was pressed (hud.ts showLevelUp), and the
   * step's answer shows the next hand. Where none comes (the server refused the step: the save moved on under it, as
   * another device's or a run's batch moves it, or a run open elsewhere; or it was pressed while another hero's roll
   * waited, dropped as sync.ts ON_A_HAND), the step's handler never runs again and no hand showed, the camp held still
   * till a reload. Once nothing waits, a hand still the last shown is shown
   * again as the server holds it, to press again; nothing is sent again by itself.
   */
  private redraftAgainIfLost(showing: object, cls: ClassName, draft: Drafting) {
    const page = onlineHere();
    if (!page) return;
    const look = () => {
      if (this.redraftShowing !== showing) return;
      if (page.sync.rolling) return void setTimeout(look, REDRAFT_LOOK_MS);
      const held = page.sync.redrafts[cls];
      if (held) this.redraftHand(held, draft);
      else this.redraftEnded(cls, 0, draft);
    };
    setTimeout(look, REDRAFT_LOOK_MS);
  }

  /** The online re-draft done (HOR-7599), as redraftKept's `done` after its write: the points freed, the camp, the lines. */
  private redraftEnded(cls: ClassName, freed: number, draft: Drafting) {
    this.redraftShowing = null;
    this.hud.closeLevelUp();
    if (freed > 0) this.world.player.skillMods = skillModsOf(this.save, cls);
    this.build = draft.shown;
    this.state = this.camp ? 'camp' : this.state;
    const owed = this.redrafting(cls, draft.onRun, draft.bound)?.hero.run.redraft ?? 0;
    const say = () => {
      if (owed > 0) this.hud.banner(`${owed} levels wait for a free slot`, 'normal');
      else this.hud.banner('Your hero is drafted anew', 'unique');
      if (freed > 0) this.hud.banner(`${freed} Skill Modifier Points on skills no longer drafted are free again`, 'normal');
    };
    if (draft.then) {
      say();
      return draft.then();
    }
    void this.restandHero().then(() => {
      say();
      const points = campSelf(this.save, cls)?.build.unspent ?? 0;
      if (points > 0) this.hud.banner(TOUCH ? `${points} stat points to place on the character screen` : `${points} stat points to place on the character screen${keyNote('character')}`, 'normal');
    });
  }

  /**
   * The camp's hero stood again (HOR-2066) under a quick fade, as a swap stands her (swapHero): her build, stats and
   * HUD as the save has them now, a kept hero just re-drafted among them, where she stands.
   */
  private async restandHero() {
    const camp = this.camp;
    if (!camp || this.swapping) return;
    this.swapping = true;
    await this.veil.down(SWAP_DOWN);
    if (this.camp === camp && this.state === 'camp') this.layCamp(camp.art, { x: this.world.player.x, y: this.world.player.y }, true);
    await this.veil.up(SWAP_UP);
    this.swapping = false;
  }

  /**
   * What a re-draft of `cls`'s hero works on, null with no bank (no Baal yet: nothing to re-draft): with `onRun` and a run
   * of hers saved, that run (HOR-2387), in its own difficulty's slots and written back to it; else her bank, in her
   * start's (HOR-2066). Its build as the re-draft draws on it (HOR-1127, meta.ts redraftBuild): the saved one at its
   * level, with a new run's Reroll, Skip and Banish (HOR-1561).
   */
  /** Whether `cls`'s saved run owes Akara's re-draft picks it has room for (HOR-2387): one left half done. */
  private runRedraftDue(cls: ClassName): boolean {
    const drafting = this.redrafting(cls, true);
    return !!drafting && drafting.hero === savedRun(this.save, cls) && (drafting.hero.run.redraft ?? 0) > 0 && redraftRoom(drafting.build()) > 0;
  }

  private redrafting(cls: ClassName, onRun: boolean, bound?: Difficulty): { hero: SavedRun; playing: Difficulty; build: () => Build; keep: (hero: SavedRun) => void } | null {
    // The slots are those of the difficulty she plays next (meta.ts redraftTarget): a waypoint start's, `bound` (HOR-4717).
    const target = redraftTarget(this.save, cls, onRun, bound);
    if (!target) return null;
    const { hero, playing } = target;
    return {
      hero,
      playing,
      build: () => redraftBuild(this.save, this.kit, hero, playing),
      keep: (drafted) => (target.onRun ? keepRun(this.save, drafted) : keepRedraft(this.save, cls, drafted)),
    };
  }

  /**
   * A window of the camp's (HOR-1130), for the hero standing here: Charsi's store and buy back (her upgrades with them),
   * Gheed's gamble in his name and voice, or the stash chest's stash, each beside the hero's inventory alone, as D2's.
   * Closing it leaves her where she stood.
   */
  /**
   * Charsi's menu over her in the camp (HOR-6256), as D2 lists Trade and Imbue over her: her store, or her Forge, D2's
   * anvil beside the inventory (the owner, 4 Nov: "you open this view as dialog option with her"). The Forge is one
   * line since HOR-7784: its window has a button for each service, the item staying on the anvil for all of them.
   */
  /** The crafted item waiting at Charsi's, its name and base ("Ghoul Gyre · Swirling Crystal"), for Collect's note. */
  private craftWaitingNote(): { text: string; color: 'orange' } | undefined {
    const record = craftRecord(this.save, this.kit.id);
    const state = record && craftOf(this.kit.id, record);
    const base = state && craftBase(state);
    return base ? { text: `${craftedName(base, state.seed)} · ${trItem(base)}`, color: 'orange' } : undefined;
  }

  private charsiMenu(id: string) {
    play(`${voiceOf(id)}.greeting`);
    const open = (only: TradePanel) => () => {
      this.hud.hideNpcMenu();
      this.openCampTrade(only, true);
    };
    const cls = this.kit.id;
    this.showCampMenu(id, [
      { label: 'Trade', note: { text: CHARSI_TRADE_NOTE, color: 'grey' as const }, run: open('store') },
      { label: FORGE_LINE, note: { text: FORGE_NOTE, color: 'grey' as const }, run: open('forge') },
      // A crafted item its run won and the save hasn't made yet (HOR-8111): online once the run is proven, or one that
      // had no room as the run ended.
      // Online, one refused with its run (HOR-8618's follow-up) keeps the line, noted so, and Charsi tries it again (a
      // refusal re-asked and proven since gives it still), Tools of the Trade beside it.
      ...(claimable(cls, craftRecord(this.save, cls)) || craftRefusedItem(cls, craftRecord(this.save, cls))
        ? [
            {
              label: CRAFT_COLLECT,
              // What waits, as Trade's and Forge's lines say what they hold (HOR-8682): its name and base in D2's crafted
              // orange; a refused one says so in red instead.
              note: craftRefusedItem(cls, craftRecord(this.save, cls)) ? { text: CRAFT_REFUSED_NOTE, color: 'red' as const } : this.craftWaitingNote(),
              run: () => {
                this.hud.hideNpcMenu();
                // Back to the camp as every line of hers goes (HOR-8759): left in 'town' with no window open, the hero
                // stood frozen, no click or key moving her, till the game was closed.
                if (this.camp) this.state = 'camp';
                this.craftCollect();
              },
            },
          ]
        : []),
      // Tools of the Trade (HOR-8111), once the hero has cleared Terror 100: a run to craft an item. Not while a crafted
      // item waits (HOR-8618): a new craft replaced it, the item lost; Collect stands in its place.
      ...(craftUnlocked(this.save, cls) && !claimable(cls, craftRecord(this.save, cls))
        ? [
            {
              label: CRAFT_NAME,
              note: { text: CRAFT_NOTE, color: 'grey' as const },
              run: () => {
                this.hud.hideNpcMenu();
                this.startAt(this.kit, { kind: 'craft' });
              },
            },
          ]
        : // Greyed till it opens, with what opens it (HOR-8740), once the hero has Terror tiers to climb.
          !craftUnlocked(this.save, cls) && terrorOf(this.save, cls)
          ? [{ label: CRAFT_NAME, note: { text: CRAFT_OPENS, color: 'grey' as const }, disabled: true, run: () => {} }]
          : []),
    ]);
  }

  private openCampTrade(only: TradePanel, greeted = false) {
    // Akara greeted the hero as her menu opened, and D2 has no farewell of hers (HOR-3298).
    const keeper =
      only === 'gamble'
        ? { name: 'Gheed', greeting: 'gheed.greeting', farewell: 'gheed.farewell' }
        : only === 'stash'
          ? { name: 'Stash', greeting: null, farewell: null }
          : only === 'akara'
            ? { name: 'Akara', greeting: null, farewell: null }
            : undefined;
    this.openTown({
      cls: this.kit.id,
      upgrades: only === 'store',
      back: () => {
        if (!this.camp) return;
        this.state = 'camp';
        document.body.classList.remove('no-run');
      },
      leaveLabel: 'Back (Esc)',
      startOn: 'store',
      only,
      ...(keeper && { keeper }),
      ...(greeted && { greeted: true as const }),
    });
  }

  /**
   * The waypoint: the way to a run (HOR-1131). D2's waypoint panel over the camp lists every start the campfire offers
   * for the hero standing here (waypointStarts.ts): a new run on each difficulty the class has open, CONTINUE, and the
   * Terror tiers' offers, each under the act it starts in. Closing it leaves her by the waypoint. Without its art (a
   * Town part before HOR-1131) it opens the campfire, as it did before, the hero lit.
   */
  private takeWaypoint(focus: 'terror' | null = null) {
    const camp = this.camp;
    this.walkTarget = null;
    this.moving = false;
    if (!camp) return;
    const kit = this.kit;
    this.state = 'town';
    // The way out is found (HOR-1290): the camp stops naming it.
    if (campHintDue(this.save)) {
      waypointFound(this.save);
      writeSave(this.save);
      camp.view.nameWaypoint = false;
    }
    const view = this.waypointView(kit, focus);
    if (hardcore()) view.unranked = () => this.unrankedWarning(kit);
    const shown = this.hud.showWaypoint(view, camp.art.manifest.waypoint ?? null, {
      warned: (text) => this.hud.banner(text, 'normal', { key: 'hardcore-unranked', ms: 10_000 }),
      close: () => {
        if (this.camp) this.state = 'camp';
      },
      start: (start) => this.startAt(kit, start),
    });
    if (shown) return;
    this.leaveCamp();
    this.state = 'select';
    document.body.classList.add('no-run');
    if (this.frontend) this.frontend.campfire(kit.id);
    else this.chooseClass();
  }

  /**
   * A Hardcore start's warning that it leaves her unranked for good: none (HOR-7493). Offline play has no leaderboard,
   * so no start leaves a hero unranked; its callers in the waypoint and a run's start are left as they are.
   */
  private unrankedWarning(_kit: Kit): string | null {
    return null;
  }

  /**
   * A start from the waypoint (HOR-1131), and REPLAY TERROR N from a tier's end screen as its replay row (HOR-2527): every
   * rule a start keeps, in one place. A Hardcore start on a test page is refused; a start that ends a saved run banks it
   * first; Akara's re-draft comes before a run she owes one.
   */
  private startAt(kit: Kit, start: WaypointStart) {
    // No Hardcore run on a test page (HOR-3539, modeSwitch.ts hardcoreRunRefusal): she stays in the camp.
    const refused = start.kind === 'replays' ? null : hardcoreRunRefusal();
    if (refused) {
      if (this.camp) this.state = 'camp';
      this.hud.banner(refused, 'normal', { key: 'hardcore-test-page' });
      return;
    }
    // Online (HOR-7089): the run's ticket first, before anything of it is written. The training ground keeps nothing, so
    // it plays with no ticket, as offline (the owner's decision 5, HOR-7092; leaveTraining puts the copy back).
    if (onlineHere() && !this.onlineReady && start.kind !== 'training') {
      if (start.kind === 'replays') return;
      const ask = () => void this.withTicket(this.onlineAsk(kit, start), () => this.startAt(kit, start));
      // Akara's re-draft the start owes, before the ticket (HOR-7600): its steps are the server's save actions (HOR-7599),
      // so the run starts from her drafted hero and its replay plays her as she picked. Asked for after the ticket, the
      // re-draft's first hand waited for the server's seed while the start ended its ticket as one that went nowhere,
      // and the run, its re-draft and its replay raced each other: proven, said unplayable, or errored.
      const owed = this.redraftBeforeTicket(kit, start);
      if (owed) return this.redraftKept(ask, owed.onRun, owed.bound);
      return ask();
    }
    const go = () => {
      if (start.kind === 'continue') void this.continueRun(kit, start.whose ?? 'hero');
      else if (start.kind === 'new') void this.startRun(kit, start.difficulty);
      else if (start.kind === 'replay') void this.startReplay(kit, start.tier);
      else if (start.kind === 'replays') return;
      else if (start.kind === 'training') void this.startTraining(kit);
      else if (start.kind === 'craft') this.startCraft(kit);
      else if (start.kind === 'siege') void this.startSiege(kit, start.infernal);
      else void this.startTerror(kit, start.offer);
    };
    // A new start that ends a saved tier run takes her as she stands: it's banked first (HOR-2607), its build and any
    // picks it owes hers before the re-draft below is asked. A Normal to Hell run's levels go with it (HOR-7682).
    // The training ground (HOR-3185) ends nothing: it takes her as she stands, her saved run kept as it is. Picks a
    // re-draft owes the hero it stands are drafted first, as below for any start (HOR-5311): she came with no skill.
    if (start.kind === 'training') {
      const owes = trainingRedraft(this.save, kit.id);
      if (owes === 'bank') return this.redraftKept(go, false, 'hell');
      if (owes === 'run' && this.runRedraftDue(kit.id)) return this.redraftKept(go, true);
      return go();
    }
    if (start.kind !== 'continue' && start.kind !== 'replays' && bankSavedRun(this.save, kit.id)) writeSave(this.save);
    // A hero Akara reset re-drafts her picks before her run starts (HOR-1127); not a copy playing out hers. In the
    // slots of the difficulty that start plays (HOR-4717): a Nightmare row's 8 and 8, a tier's Hell's 10 and 10.
    if (start.kind !== 'continue' && keptHero(this.save, kit.id)?.run.redraft) return this.redraftKept(go, false, start.kind === 'new' ? start.difficulty : 'hell');
    // A re-draft of her saved run left half done (a closed tab) is finished before CONTINUE plays it (HOR-2387).
    if (start.kind === 'continue' && (start.whose ?? 'hero') === 'hero' && this.runRedraftDue(kit.id)) return this.redraftKept(go, true);
    go();
  }

  /**
   * The re-draft an online start owes before its ticket (HOR-7600), as startAt asks it after: her bank's for a start, in
   * the slots of the difficulty it plays, or her saved run's for CONTINUE. None where a saved run of hers is banked by
   * the start first (bankSavedRun, written once the ticket is in): that one is still drafted after the ticket, and its
   * replay says so (tools/replay/play.ts owesRedraft). Only her standing hero's, whom the re-draft drafts.
   */
  private redraftBeforeTicket(kit: Kit, start: WaypointStart): { onRun: boolean; bound?: Difficulty } | null {
    const cls = kit.id;
    if (cls !== this.kit.id || !this.camp) return null;
    if (start.kind === 'continue') return (start.whose ?? 'hero') === 'hero' && this.runRedraftDue(cls) ? { onRun: true } : null;
    const bank = keptHero(this.save, cls);
    if (!bank?.run.redraft || standingBank(this.save, cls) !== bank) return null;
    return { onRun: false, bound: start.kind === 'new' ? start.difficulty : 'hell' };
  }

  /** What the waypoint offers `kit`'s hero (HOR-1131): the campfire's starts, as waypointStarts.ts lays them. */
  private waypointView(kit: Kit, focus: 'terror' | null = null) {
    const cls = kit.id;
    const save = this.save;
    const run = savedRun(save, cls);
    const record = terrorOf(save, cls);
    // What every start takes her as: her bank, with a saved tier run it ends banked over it (HOR-2607, HOR-7682).
    const hero = standingBank(save, cls);
    // Wirt's Leg turns one offer into the Moo Moo Farm (HOR-551), and a key set one into a Pandemonium level (HOR-6176),
    // as the campfire's TERROR panel shows them.
    const offers = record && hero ? offersShown(save, cls, record) : null;
    // A saved replay's CONTINUE says so (HOR-1333): "Terror 37 · replay".
    const savedName = (saved: SavedRun) => {
      // A saved run of The Siege (HOR-8155) by its name.
      if (saved.run.siege) return saved.run.siege.infernal ? INFERNAL_NAME : SIEGE_NAME;
      const tier = saved.run.terror;
      if (tier === undefined) return DIFFICULTY_NAMES[saved.difficulty];
      return record?.replay?.tier === tier ? replayName(tier) : tierName(tier);
    };
    const view = waypointStarts({
      focus,
      name: kit.name,
      // Ending a tier run costs a tier death (HOR-2243), her level kept (HOR-2607); a Normal to Hell run's end sends her
      // back to her bank's level where the run stands above it, or on a first climb to 1 (HOR-7682).
      // A saved Uber Tristram or Pandemonium run: its taken offer holds the organs or keys (pandemonium.ts finaleOf, uberOf).
      saved: run && { act: run.act - 1, difficulty: savedName(run), level: continueLevel(run), tier: run.run.terror !== undefined, back: runEndBack(run, hero), ...savedSpent(run, record) },
      // A retired copy's saved run that plays out once (HOR-2275).
      others: retiredOf(save, cls).flatMap((copy, whose) =>
        copy.playOut && copy.run ? [{ act: copy.run.act - 1, difficulty: copy.run.run.terror ? tierName(copy.run.run.terror) : DIFFICULTY_NAMES[copy.run.difficulty], level: continueLevel(copy.run), whose }] : [],
      ),
      open: unlockedDifficulties(save, cls),
      kept: (difficulty) => (heroStart(save, cls, difficulty) ? (hero?.run.level ?? null) : null),
      terror:
        record && hero && offers
          ? {
              tier: record.open,
              // The keys and organs the save holds (HOR-6157), once it holds any.
              hover: [tierLine(record.open), `Your level-${hero.run.level} ${kit.name} · ${bestTierLine(record.best)}`, offersPay(offers.map(({ offer }) => offer)), ...heldLines(save)],
              // A set's row beside the three offers (HOR-8160) starts by its own row, past theirs (cowLevel.ts UBER_ROW).
              offers: offers.map(({ row, offer }) => {
                // An uber's past UBER_TIER_CAP plays at it (HOR-6485): its row and hover box say that tier.
                const tier = runTier(offer);
                return {
                  row,
                  act: offer.act,
                  cow: !!offer.cow,
                  ...(offer.uber && { uber: UBERS[offer.uber].name }),
                  ...(offer.finale && { uber: FINALE_NAME, cost: FINALE_COST }),
                  ...(tier !== record.open && {
                    tier,
                    hover: [tierLine(tier), `Your level-${hero.run.level} ${kit.name} · ${bestTierLine(record.best)}`, payLine(tier), ...heldLines(save)],
                  }),
                  affixes: offerAffixes(offer),
                };
              }),
              // The replay row (HOR-1333), once she has cleared a tier on her climb (HOR-2512: not a restart's best):
              // its hover box as an offer's, for the tier picked.
              replay:
                record.cleared >= 1
                  ? {
                      max: record.cleared,
                      ...(record.pick !== undefined && { last: record.pick }),
                      hover: (tier: number) => [
                        tierLine(tier),
                        `Your level-${hero.run.level} ${kit.name} · ${bestTierLine(record.best)}`,
                        // What it pays goes by its tier (terrorAffixes.ts tierPay, HOR-5245).
                        payLine(tier),
                        `New affixes each time · Terror ${record.open} stays open`,
                      ],
                    }
                  : null,
            }
          : null,
      // The training ground (HOR-3185): open with the Terror tiers, her level as she stands (it ends no run, HOR-7682).
      training: record && hero ? { level: (standingHero(save, cls) ?? hero).run.level, tier: record.open } : null,
      // The Siege (HOR-8155): open with the Terror tiers, as Hell's Baal opens both; its best run under its row.
      // The Siege's rows: its best (the shared board's, "· Infernal" where The Infernal Siege made it, HOR-8740), and the
      // tier toward The Infernal Siege's 300.
      siege: record && hero ? { level: hero.run.level, best: ((best) => (best ? (best.infernal ? `Best: ${siegePlace(best)} · Infernal` : `Best: ${siegePlace(best)}`) : null))(siegeOf(save, cls)?.best), infernal: infernalOpen(save, cls), tierBest: record.best } : null,
    });
    // The class for her pinned replay tiers and the 1-click Training stone (QoL suite #5/#6).
    return { ...view, cls, hasTraining: !!(record && hero) };
  }

  /** D2's Esc menu over the camp: its Options, back to the camp, or out to the main menu. */
  private campMenu() {
    this.state = 'paused';
    const actions = {
      exit: () => {
        this.hud.hidePause();
        this.leaveCamp();
        document.body.classList.add('no-run');
        this.toMainMenu();
      },
      resume: () => this.resume(),
    };
    if (this.frontend) this.frontend.gameMenu(actions, null, this.onlineMenuLines());
    else this.hud.showPause(actions);
  }

  /** The character select; picking a class loads it and starts a run. */
  private chooseClass() {
    this.state = 'select';
    this.plainSelect().show(
      // Online, a run starts with its ticket, as D2's campfire starts it (HOR-8196): startClass alone is refused there.
      (kit) => void (onlineHere() ? this.startRun(kit, 'normal') : this.startClass(kit)),
      (kit) => void this.continueRun(kit),
    );
    // The fresh start's offer (HOR-1053) over it, the first time a player from before it gets here, as over D2's menu.
    if (!this.plainNoteUp && !warlockKept() && freshStartDue(this.save)) {
      this.plainNoteUp = true;
      showPlainFreshStart({
        no: () => {
          this.plainNoteUp = false;
          freshStartDeclined(this.save);
          writeSave(this.save);
        },
        yes: () => startFresh(this.save),
      });
    }
  }

  private plainSelect() {
    return (this.classSelect ??= new ClassSelect(
      () => this.transferSave(),
      (cls) => savedRunView(savedRun(this.save, cls)),
      () => this.openReport(),
    ));
  }

  /** Transfer Save, between runs only: an imported save is in place for the next run, Charsi's and the inventory. */
  private transferSave() {
    // Online the server holds the only copy: no export or import (the design, section 1).
    if (onlineHere()) return;
    this.saveTransfer ??= new SaveTransfer({
      current: () => this.save,
      exportDue: () => exportDue(this.save),
      // START OVER (HOR-7547), SAVES' since the owner's play-test: D2's two questions over PLAY OFFLINE's screen.
      ...(this.frontend && { startOver: () => this.frontend?.askStartOver() }),
      // Never in place of a save with D2R's Warlock on a game without the Warlock (HOR-4429, warlockKept): SAVES says why,
      // the save in play as it was.
      replace: (save) => {
        if (warlockKept()) return 'warlock';
        // A save brought in on purpose isn't offered a fresh start (HOR-1053).
        freshStartDeclined(save);
        this.save = save;
        // The save it replaces is kept aside first (HOR-1247).
        const stored = importSave(save);
        // Its Stones of Jordan go on the chase ledger as finds, once a save (HOR-406, clone.ts).
        if (startSojLedger(save)) writeSave(save);
        // Her look is the new save's gear: dressed again as START next opens the camp (HOR-7547).
        this.redress = true;
        // Refused by storage: SAVES says so (HOR-8266).
        return stored;
      },
    });
    this.saveTransfer.open();
  }

  /**
   * REPORT (HOR-510): the game canvas captured as it shows now (in a run: the screen's frame of the stage, drawn again,
   * since a WebGL canvas keeps no frame to read), then the form over the screen showing, with the run's context read at
   * this moment.
   */
  private openReport() {
    const canvas = this.inRun || this.state === 'camp' ? (attempt('report: capture', () => this.app.renderer.extract.canvas({ target: this.app.stage, frame: this.app.screen }) as HTMLCanvasElement) ?? null) : null;
    this.reportForm ??= new ReportForm();
    this.reportForm.show({ canvas, context: this.reportContext() });
  }

  /** What a report says of the platform, the run, the build, the worn gear and Charsi's ranks (reportContext.ts). */
  private reportContext(): ReportContext {
    // Whether the save was changed outside the game (HOR-2866), or came in by an import, beside the platform's lines.
    const save = this.save.leaderboard?.edited ? 'edited outside the game' : this.save.leaderboard?.imported ? 'imported' : 'as played';
    const context: ReportContext = { platform: `${platformContext()}\nsave: ${save}`, charsi: charsiContext(this.save) };
    const world = this.world;
    if (!this.inRun || !world) return { ...context, run: runContext(null) };
    const where = this.runPlace(world, true);
    // A tier's run is a continued one (terror.ts tierStart): CONTINUE's is 'resumed', not 'continued' (HOR-3311).
    const start = world.terror ? (this.runStart === 'resumed' ? 'resumed' : 'terror') : this.runStart === 'saved hero' || this.runStart === 'terror' ? this.runStart : this.continuedAt !== null ? 'continued' : this.runStart;
    return {
      ...context,
      run: runContext({ cls: this.kit.name, difficulty: this.difficulty, start, where, time: world.time, level: this.level, state: this.state, ...(world.terror && { tier: world.terror.tier }) }),
      build: buildContext(this.build),
      gear: gearContext(this.equippedOf(this.kit.id), this.level, this.kit.id, {
        window: charmsOf(this.save, this.kit.id),
        inventory: this.inventoryOf(this.kit.id).filter(isCharm).length,
      }),
    };
  }

  /**
   * A waypoint row's start (HOR-2240): the class's one hero from her bank (meta.ts heroStart), on past Baal into the
   * difficulty after the one she banked on, or into Act I of any other she has open; with no bank (a new hero at level
   * 1), a fresh run.
   */
  /**
   * Online, a start that didn't go: she stays in the camp, and `line`, where there's one, says why in D2's banner. From a
   * run's end screen (PLAY AGAIN, a replay, NEXT TIER, Charsi's after a run) she goes to the camp, where the refusal's
   * popup waits for her: the start had hidden the end screen, and with no camp the popup never came, leaving the beta's
   * page on a dead hero with nothing to press (12 Nov, PLAY AGAIN in an update's last minutes).
   */
  private onlineRefused(line: string | null) {
    if (this.camp) this.state = 'camp';
    else this.toMenu();
    if (line) this.hud.banner(line, 'normal', { key: 'online-runs' });
  }

  /**
   * Whether a start may go on: true unless the hero's run is under way on another device (still sending, and not this
   * device's; `quiet` comes on Softcore's old 30 s rhythm, runLimits.ts quietOf, so 45 s is 90 s there), where D2's
   * popup asks first: CANCEL (false) or START HERE (true), which ends that run (moment 38).
   */
  private async onlineElsewhere(cls: string): Promise<boolean> {
    const page = onlineHere();
    if (!page || !this.frontend || !this.camp) return true;
    const state = await page.client.runState(page.mode);
    const open = state.status === 200 ? state.body.open : null;
    let mine: string | null = null;
    try {
      mine = localStorage.getItem(RUN_KEY(page.mode));
    } catch {
      // No storage: no run of this device's to know.
    }
    if (!open || open.cls !== cls || open.run === mine || open.quiet >= 45_000) return true;
    if (this.camp) this.state = 'camp';
    // The question waits for the player, maybe till the camp is back: no start is held back meanwhile (ticketing).
    this.ticketing = false;
    return new Promise((answer) => this.onlineSay(ELSEWHERE, { cancel: 'CANCEL', no: () => answer(false), okLabel: 'START HERE', ok: () => answer(true) }));
  }

  /**
   * A start the server refused (HOR-7092): a Hardcore hero waiting for her tail (moments 44 and 45, LAY TO REST past a
   * day), the server full, shut or newer, the session gone, or anything else: THE RUN DIDN'T START.
   */
  private async onlineTicketRefused(cls: string, ticket: { refused: string; line?: OwnerLine; update?: UpdateNotice; now?: number; retryAfter?: number; why?: string }, packed = false) {
    const { refused } = ticket;
    // The beta's own sim pack sent and the start still refused (HOR-8709): the build's simulation is what's missing,
    // which no extraction or reload of the player's changes.
    if (packed && refused === 'build_old' && ticket.why === 'no_simulation') return this.onlineSay(START_REFUSED, { key: 'online-start' });
    if (refused === 'locked') return this.onlineLocked(cls);
    if (refused === 'full') return this.onlineStop('full');
    if (shut(refused)) return this.onlineShutAnswer(ticket, ticket.line);
    // An online update's last 2 minutes (HOR-7716): why, and when.
    if (refused === 'update_soon') return this.onlineSay(startSoon(ticket.update ? minutesTo(ticket.update.at, ticket.now ?? Date.now()) : 2), { key: 'online-start' });
    // No simulation for this page's game data while it plays the player's own files (HOR-7941): the way out is the
    // site's hosted files, not a reload, which brings the same files back. The setup screen switches (setup.ts).
    if (refused === 'build_old' && ticket.why === 'no_simulation' && !IN_APP && ownFilesInUse()) {
      const hosted = () => leaveOnPurpose(() => location.assign(new URL('/setup.html?use=hosted', location.origin)));
      return this.onlineSay(CAMP_OWN_FILES, { ok: hosted, okLabel: 'HOSTED FILES', cancel: 'CANCEL', key: 'online-build' });
    }
    // The same in the desktop app (HOR-8373): its extraction differs from those the server checks runs with, and the
    // restart for a new build it used to ask for never changed that. RE-EXTRACT is the menu's Re-extract game files.
    const reextract = appReextract();
    if (refused === 'build_old' && ticket.why === 'no_simulation' && IN_APP && reextract) {
      return this.onlineSay(CAMP_APP_FILES, { ok: () => leaveOnPurpose(() => void reextract()), okLabel: 'RE-EXTRACT', cancel: 'CANCEL', key: 'online-build' });
    }
    if (refused === 'build_old') return this.onlineStop('build');
    // Too many short runs in the last hour (HOR-7772): why, and how long till one may start.
    if (refused === 'too_many_runs') return this.onlineSay(tooManyRuns(Math.max(1, Math.ceil((ticket.retryAfter ?? 60) / 60))), { key: 'online-start' });
    if (refused === 'unauthorized' || refused === 'bad_session') return leaveOnline(false, 'signedOut');
    if (refused === 'banned') return leaveOnline(false, 'banned');
    if (refused === 'official_app_needed') return this.onlineSay(OFFICIAL_APP_NEEDED, { key: 'online-start' });
    // An account that plays D2R's Warlock, from a game extracted from classic Diablo II (HOR-4429): RE-EXTRACT, in the app.
    if (refused === 'd2r_account') {
      const again = IN_APP ? appReextract() : null;
      return this.onlineSay(D2R_ACCOUNT, again ? { ok: () => leaveOnPurpose(() => void again()), okLabel: 'RE-EXTRACT', cancel: 'CANCEL', key: 'online-start' } : { key: 'online-start' });
    }
    this.onlineSay(START_REFUSED, { key: 'online-start' });
  }

  /** Hardcore heroes this page saw locked, by class: their runs, kept for the tab, so the camp says how each ends. */
  private static readonly LOCKED_KEY = 'd2s:online-locked';
  private lockedSeen(): Record<string, string> {
    try {
      return JSON.parse(sessionStorage.getItem(Game.LOCKED_KEY) ?? '{}') as Record<string, string>;
    } catch {
      return {};
    }
  }
  private keepLockedSeen(seen: Record<string, string>) {
    try {
      if (Object.keys(seen).length) sessionStorage.setItem(Game.LOCKED_KEY, JSON.stringify(seen));
      else sessionStorage.removeItem(Game.LOCKED_KEY);
    } catch {
      // No storage: the camp says only what this page sees.
    }
  }

  /**
   * A Hardcore hero locked till her run's tail is replayed (moments 44, 45): YOUR HERO IS WAITING, saying whether the
   * server is checking it or, with no tail here, settling the run from what it got within minutes (HOR-9228); past a day
   * locked, LAY TO REST (the owner's decision 9), asked again before it buries her.
   */
  private async onlineLocked(cls: string) {
    const page = onlineHere();
    if (!page) return;
    const state = await page.client.runState(page.mode);
    const lock = state.status === 200 ? state.body.locked.find((l) => l.cls === cls) : undefined;
    if (lock) this.keepLockedSeen({ ...this.lockedSeen(), [cls]: lock.run });
    let tailHere = false;
    try {
      tailHere = (JSON.parse(localStorage.getItem(TAIL_KEY(page.mode)) ?? 'null') as { run?: string } | null)?.run === lock?.run;
    } catch {
      // No tail kept here.
    }
    const elsewhere = lock?.replay === 'waiting' && !tailHere;
    // LAY TO REST from the server's `restAt`, 24 hours after her run's end.
    const rest = !!lock && Date.now() >= lock.restAt;
    const note = elsewhere ? LOCKED_ELSEWHERE : LOCKED;
    if (!rest) return this.onlineSay({ ...note, lines: [...(note.lines ?? [])] }, { key: 'online-locked' });
    this.onlineSay({ ...note, lines: [LAY_TO_REST_OFFER] }, { cancel: 'OK', okLabel: 'LAY TO REST', key: 'online-locked', ok: () => this.onlineSay(LAY_TO_REST_ASK, { cancel: 'CANCEL', okLabel: 'LAY TO REST', ok: () => void this.layToRest(cls) }) });
  }

  /** LAY TO REST (decision 9): the hero buried as a death by the server, the camp laid again from its save. */
  private async layToRest(cls: string) {
    const page = onlineHere();
    if (!page) return;
    const answer = await page.client.layToRest(cls);
    if (answer.status === 503 && shut(answer.body.error)) return this.onlineShutAnswer(answer.body, answer.body.line);
    if (answer.status !== 200) return this.hud.banner(answer.body.error === 'too_soon' ? LAY_TO_REST_SOON : answer.body.error === 'not_locked' ? TAIL_ALIVE : CAMP_UNREACHABLE, 'normal', { key: 'online-rest' });
    const seen = this.lockedSeen();
    delete seen[cls];
    this.keepLockedSeen(seen);
    page.sync.replace(answer.body.save as unknown as Save, answer.body.version, 'rest');
    this.redress = true;
    if (this.camp) void this.enterCamp(this.kit);
  }

  /**
   * The Hardcore heroes this page saw locked, asked after (moment 46): one unlocked lives (a banner) or died in her last
   * seconds (D2's popup, its save read again). Asked as the camp opens, and every 20 s while she's in it with one waiting.
   */
  private async onlineTails() {
    const page = onlineHere();
    const seen = this.lockedSeen();
    if (!page || page.mode !== 'hardcore' || !Object.keys(seen).length) return;
    const state = await page.client.runState(page.mode);
    if (state.status !== 200) return;
    // Settled: her run ended on the server and she's no longer locked. A run the server still holds open (the page gave
    // up on it by its own silence first) isn't locked yet either, and is no replay.
    const open = state.body.open;
    const done = Object.keys(seen).filter((cls) => open?.run !== seen[cls] && !state.body.locked.some((l) => l.cls === cls));
    if (!done.length) return;
    // The save after her tail, read again only while she stands in the camp with no run under way or asked for and no
    // move waiting to go: a save replaced under a run or unsent moves would undo them. Otherwise asked again later.
    const quiet = () => this.state === 'camp' && !!this.camp && !this.onlineRun && !this.onlineReady && !page.run && !page.sync.busy;
    if (!quiet()) return;
    const loaded = await page.client.load(page.mode);
    if (loaded.status !== 200 || !loaded.body.save || !quiet()) return;
    for (const cls of done) delete seen[cls];
    this.keepLockedSeen(seen);
    page.sync.replace(loaded.body.save as unknown as Save, loaded.body.version, 'tail');
    for (const cls of done) {
      const died = !this.save.heroes?.[cls as ClassName];
      if (died) this.onlineSay(TAIL_DIED, { key: `online-died-${cls}` });
      else this.hud.banner(TAIL_ALIVE, 'normal', { key: 'online-tail' });
    }
    if (done.some((cls) => !this.save.heroes?.[cls as ClassName])) this.redress = true;
  }
  private tailWatch: ReturnType<typeof setInterval> | null = null;

  /**
   * She stands in the online camp (HOR-7092): what online play has to say comes up (a run the page before left, one the
   * server ended), and the heroes waiting for their tails are asked after.
   */
  private onlineCampArrived() {
    const page = onlineHere();
    if (!page) return;
    for (const note of page.campNotes.splice(0)) this.onlineSay(note);
    // A re-draft the server holds open for this hero (HOR-7599): a reload goes on from its hand, as offline's goes on
    // from its last card.
    const held = page.sync.redrafts[this.kit.id];
    if (held && this.state === 'camp') this.redraftOnline(undefined, held.onRun, held.bound ?? undefined);
    this.onlineNext();
    void this.onlineTails();
    this.tailWatch ??= setInterval(() => {
      if (this.state === 'camp') void this.onlineTails();
    }, 20_000);
  }

  /**
   * The Esc menu's lines on an online page (HOR-7092, moments 26 and 42): in a run that could rank (a Pit tier, lines.ts
   * pauseShown; The Siege no longer, HOR-8821), the pause it may still take and rank, then who's online, in grey.
   */
  private onlineMenuLines(): { text: string; color: 'gold' | 'red' | 'grey' }[] {
    const page = onlineHere();
    if (!page) return [];
    const run = this.onlineRun;
    const ranks = run && !this.training && pauseShown(this.world) && !this.camp;
    const pause = ranks ? pauseLine(run.pauseLeftMs()) : null;
    return [...(pause ? [pause as { text: string; color: 'gold' | 'red' }] : []), ...(page.account.name ? [{ text: onlineAs(page.account.name, page.mode), color: 'grey' as const }] : [])];
  }

  /** The line a run that stopped ranking waits to say till it's in play again (HOR-9459), or null. */
  private unrankedHeld: string | null = null;
  private showUnranked() {
    const line = this.unrankedHeld;
    this.unrankedHeld = null;
    if (line && this.world && !this.camp) this.hud.banner(line, 'normal', { key: 'online-unranked', ms: 12_000, hold: true });
  }

  /** A ranked run back from a pause with 2 minutes or less left of the cap: said once a run (decision 8). */
  private pauseWarned: string | null = null;
  private onlinePauseWarn() {
    const run = this.onlineRun;
    if (!run || this.training || !pauseShown(this.world) || this.pauseWarned === run.ticket.run) return;
    const left = run.pauseLeftMs();
    if (left <= 0 || left > 120_000) return;
    this.pauseWarned = run.ticket.run;
    this.hud.banner(pauseWarn(Math.ceil(left / 60_000)), 'normal', { key: 'online-pause' });
  }

  /** What a start asks the server for (online/api.ts RunAsk): its kind, difficulty and tier. */
  private onlineAsk(kit: Kit, start: WaypointStart): Omit<RunAsk, 'version' | 'hash' | 'data'> {
    const cls = kit.id;
    if (start.kind === 'continue') {
      const saved = savedRun(this.save, cls, start.whose ?? 'hero');
      return { cls, kind: 'continue', difficulty: saved?.difficulty ?? 'normal', tier: saved?.run.terror ?? null };
    }
    if (start.kind === 'new') return { cls, kind: 'run', difficulty: start.difficulty, tier: null };
    if (start.kind === 'replay') return { cls, kind: 'replay', difficulty: 'hell', tier: start.tier };
    // Tools of the Trade (HOR-8111): a run of its own kind, at Terror 100.
    if (start.kind === 'craft') return { cls, kind: 'craft', difficulty: 'hell', tier: CRAFT_UNLOCK };
    // The Siege (HOR-8155): its ticket names the tier it starts at, The Infernal Siege's its own.
    if (start.kind === 'siege') return { cls, kind: 'siege', difficulty: 'hell', tier: start.infernal ? SIEGE_PACE.infernalTier : 1 };
    const offer = start.kind === 'terror' ? terrorOf(this.save, cls)?.offers[start.offer] : undefined;
    return { cls, kind: 'terror', difficulty: 'hell', tier: offer?.tier ?? terrorOf(this.save, cls)?.open ?? 1 };
  }

  /**
   * An online run's ticket is being asked (withTicket, HOR-8532): the camp's weapon swap waits (weaponSwap.ts swapper's
   * `starting`). The ask carries the hash of the copy as it stood, and the run starts from the server's save; a swap
   * then was a camp save action the copy took after that hash, which the server applied only after the ticket, as the
   * run's own action, or refused (`run_open`, a slow ticket) with the copy put back. Either way the page's run dressed
   * her from the copy, set II's Call to Arms on and its Battle Orders cast, its replay from the run's start save, and the
   * honest run was refused at its first checked batch with set II's skills on the page and no swap in its log.
   */
  private ticketAsked = false;
  /** A start's ticket is being asked (withTicket, HOR-8706), from the run before's settling to the ticket's answer. */
  private ticketing = false;

  /**
   * An online run's ticket (HOR-7089, online/run.ts), then `go`, the start as offline plays it: the server's seeds for
   * the run and its first act, and its batches from its first tick. A start the server refuses stays in the camp, said
   * why: a Hardcore hero its tail rule locks, or no server.
   */
  private async withTicket(ask: Omit<RunAsk, 'version' | 'hash' | 'data'>, go: () => unknown) {
    const page = onlineHere();
    if (!page) return go();
    // A start pressed again while its ticket is asked (HOR-8706: PLAY AGAIN's Enter twice, an offer clicked again on a
    // slow server) asks nothing: a second ticket from the same save played both runs, the first till the second's answer
    // came, each counting itself in the Codex's and the thief's luck, and the second's first batch was refused.
    if (this.ticketing) return;
    this.ticketing = true;
    let ticket: Awaited<ReturnType<typeof OnlineRun.ticket>>;
    // The beta's own sim pack (HOR-8709): sent for this start (`packed`), or that failed (`packFailed`).
    let packed = false;
    let packFailed = false;
    try {
      // The run before, its last batch still unanswered (NEXT TIER clicked as the win goes): answered first, or left, its
      // Hardcore tail sent; one that never began (a start left at a re-draft) the server ends as this one starts.
      const before = this.onlineRun;
      if (before && !before.over) {
        await before.settle();
        if (!before.over) await before.abandon();
      }
      this.onlineRun = null;
      // The hero's run under way on another device: asked before anything ends it, CANCEL first (moment 38).
      if (!(await this.onlineElsewhere(ask.cls))) return this.onlineRefused(null);
      this.ticketing = true;
      const data = this.dataHashed || (await dataHash().catch(() => '0'));
      const asked = () => {
        // The ticket asked for under D2's loading screen, its gold line saying so; on a fast answer it's never drawn.
        const starting = setTimeout(() => this.frontend?.starting(STARTING), 300);
        // No weapon swap till it's answered (ticketAsked, HOR-8532).
        this.ticketAsked = true;
        return OnlineRun.ticket(page.client, page.sync, { ...ask, data }).finally(() => {
          clearTimeout(starting);
          this.ticketAsked = false;
        });
      };
      ticket = await asked();
      // The beta (HOR-8709, online/betaPack.ts): no simulation for this extraction's game data, every tester's on
      // batch/next's extractor, which extracting again never changes. The game sends its own sim pack, then asks once more.
      if ('refused' in ticket && ticket.refused === 'build_old' && ticket.why === 'no_simulation' && packSender(page.client.transport)) {
        this.frontend?.starting(PACK_PREPARING);
        const sent = await sendBetaPack(page.client, data);
        diagnostics.note(sent?.sent ? 'note' : 'warn', `online: the beta's sim pack of ${data} ${sent?.sent ? 'sent' : `not sent (${sent?.status ?? 'no answer'} ${sent?.error ?? ''})`}`);
        if (sent?.sent) {
          packed = true;
          ticket = await asked();
        } else packFailed = true;
      }
    } finally {
      this.ticketing = false;
    }
    if (packFailed) {
      if (this.frontend?.open) this.frontend.hide();
      this.onlineRefused(null);
      return void this.onlineSay(PACK_FAILED, { key: 'online-start' });
    }
    if ('refused' in ticket) {
      diagnostics.note('warn', `online: the run's ticket was refused (${ticket.refused})`);
      if (this.frontend?.open) this.frontend.hide();
      this.onlineRefused(null);
      return void this.onlineTicketRefused(ask.cls, ticket, packed);
    }
    let lost: ReturnType<typeof setInterval> | null = null;
    // The tier this run could put on the Ladder, as its world last stood when a batch was taken (pauseShown: a Terror
    // tier of the Pit, not an Uber level, the training ground or The Siege), or null: what the unranked line names.
    let ladderTier: number | null = null;
    const run = new OnlineRun(ticket, page.client, page.sync, {
      // A server-applied save action (a smith's window) is replayed on the run's confirmed copy with the same dolls the
      // game's own actions use; heroGear alone refuses a hireling's wear ('gone'), and the copy parts from the server's.
      actionEnv: () => this.actionEnv(),
      // The server stopped ranking it (HOR-9459): said the moment it does, with the rule and what to do about it.
      unranked: (cause) => {
        if (ladderTier === null) return;
        diagnostics.note('note', `online: the run stopped ranking (${cause})`);
        // Paused or hidden (a pause past its cap is mostly heard then), it waits for the run to go on: a banner's time
        // is the clock's, and would run out unseen.
        if (this.world && !this.camp && this.onlineRun === run) {
          this.unrankedHeld = unrankedLine(cause, ladderTier);
          if (this.state !== 'paused' && !document.hidden) this.showUnranked();
        } else this.onlineSay(unrankedPopup(cause, ladderTier), { key: 'online-unranked' });
      },
      ended: (ended) => {
        if (lost) clearInterval(lost);
        lost = null;
        this.onlineEnded(run, ended);
      },
      // Online play's notice in each batch's answer (HOR-7716): an update coming, the shut, online open again.
      notice: (notice) => this.onlineNotice(notice),
      // The connection lost: a banner counting down to the run's end, and one as it's back (moment 39, decision 7).
      trouble: (on) => {
        if (on && !lost) {
          const tell = () => {
            const at = run.cutOffAt();
            if (at === null || run.over) return;
            const lines = [connectionLost(secondsLeft(at, Date.now())), ...(run.mode === 'hardcore' ? [NEVER_KILLS] : [])];
            this.hud.bannerLines(lines, 'normal', { key: 'online-lost', ms: 2500 });
          };
          tell();
          lost = setInterval(tell, 1000);
        } else if (!on && lost) {
          clearInterval(lost);
          lost = null;
          this.hud.banner(CONNECTION_BACK, 'normal', { key: 'online-lost' });
        }
      },
    });
    run.sum = () => (this.world ? this.worldSum().all : 0);
    run.check = (end) => {
      if (this.world && !this.camp) ladderTier = pauseShown(this.world) ? this.world.terror!.tier : null;
      return this.world ? this.batchCheck(this.world, end) : null;
    };
    // The act as this page plays it (HOR-8849, pageSession.ts actDiag), on each batch's log for a moderator: read alone.
    run.diag = () => actDiag(gearLoadsOf(this.kit.id));
    this.onlineRun = run;
    page.run = run;
    this.onlineReady = true;
    // Its batches from now: a re-draft's cards before the run (redraftKept) are its time too, and the server hears them.
    run.begin();
    try {
      go();
    } finally {
      if (this.frontend?.open && this.state === 'camp') this.frontend.hide();
      // A start that went nowhere (an offer gone, a hero not there) ends its ticket, so the server holds nothing open;
      // the re-draft's cards still up keep it for when they're done, and so does its hand still waiting for the server's
      // seed (HOR-7600: ended there, the re-draft went on under a run already over).
      if (this.onlineReady && this.onlineRun === run && this.state !== 'levelUp' && !page.sync.rolling && !page.sync.redrafts[ask.cls as ClassName]) {
        this.onlineReady = false;
        void run.finish('quit');
      }
    }
  }

  /**
   * The online run is over (HOR-7089): the copy is the server's save. Over by the server while she still plays (its
   * silence, a check it failed, the connection lost past the silence), the run is left for the camp, said so.
   */
  private onlineEnded(run: OnlineRun, ended: RunEnded) {
    if (this.onlineRun !== run) return;
    this.onlineRun = null;
    const page = onlineHere();
    if (page?.run === run) page.run = null;
    diagnostics.note('note', `online: the run ended (${ended.reason}${ended.ranked ? ', ranked' : ''}${ended.locked ? ', locked' : ''})`);
    const byGame = ended.reason === 'death' || ended.reason === 'won' || ended.reason === 'quit' || ended.reason === 'left';
    // Ended while online is shut (HOR-7716): kept, and the camp says so and when online is back; OK to the main menu, as
    // the camp's own shut popup (the same one: dropped once online opens).
    if (byGame && this.notices.shut) {
      const note = this.notices.updating ? runKeptUpdating(this.onlineBackAt()) : campClosed(ownerLine(this.notices.last?.line, serverLanguage()));
      this.onlineSay(note, { ok: () => this.onlineToMenu(), key: 'online-closed' });
    }
    // A start's art still loading (HOR-7704), before any world of the run: back to the camp too, the start stopping there.
    if (byGame || (!this.world && this.state !== 'loading') || this.camp || this.state === 'dead' || this.state === 'select') return;
    this.hud.hidePause();
    this.state = 'dead';
    this.runOver = true;
    // The run is over on the page too (HOR-8338): what it held is the server's to keep, as it ended it. Left running past
    // a boss's fall, the camp's hidden page banked her through his portal from the camp's own world (bankHidden, win.ts
    // winAtPortal): her kept hero's clock went to the camp's and her belt to none, and the next tier started from it.
    if (this.world) this.purse.lost(this.world);
    this.won = null;
    // Back to the camp (the hero is still online), where D2's popup says what happened (moments 40, 41): never why
    // the server ended it.
    const note = ended.reason === 'silence' ? lostEnded(!!ended.locked) : SERVER_ENDED;
    if (this.campOn && this.frontend) this.onlineSay(note, { key: 'online-run-over' });
    else tell(`online:run-over:${run.ticket.run}`, note);
    if (ended.locked && run.mode === 'hardcore') this.keepLockedSeen({ ...this.lockedSeen(), [run.ticket.cls]: run.ticket.run });
    this.toMenu();
  }

  private startRun(kit: Kit, difficulty: Difficulty) {
    if (onlineHere() && !this.onlineReady) return void this.withTicket({ cls: kit.id, kind: 'run', difficulty, tier: null }, () => this.startRun(kit, difficulty));
    // A ?t= test start (config.ts) is a fresh run at that time on its clock, as it always was: her bank stays as it is.
    // Any other ends her saved run: a tier run's banked first, as she stands (HOR-2607); a Normal to Hell run's levels go
    // with it, as a death's do (HOR-7682).
    if (DEBUG.start === 0 && bankSavedRun(this.save, kit.id)) writeSave(this.save);
    const start = DEBUG.start > 0 ? null : heroStart(this.save, kit.id, difficulty);
    return start ? this.startClass(kit, difficulty, start.run, start.onward ? 'onward' : 'start') : this.startClass(kit, difficulty);
  }

  /**
   * Loads the class's own art, missiles and sounds (once per class) under the loading screen, then starts a run with it
   * on `difficulty` (?difficulty= overrides it, for testing). `resume`: a saved run to start over, or with 'onward' a
   * snapshot to go on from past Baal (HOR-465), or with 'terror' a tier run's start (HOR-558, startTerror).
   */
  private async startClass(kit: Kit, difficulty: Difficulty = 'normal', resume?: SavedRun, mode: StartMode = 'resume') {
    // No Hardcore run on a test page (HOR-3539), whichever way it was asked for: the waypoint says why first.
    const refused = hardcoreRunRefusal();
    if (refused) return void this.hud.banner(refused, 'normal', { key: 'hardcore-test-page' });
    // Online, only a start that took its ticket (withTicket); the Training Ground, which keeps nothing, takes none, said
    // once the first time (HOR-7092).
    if (onlineHere() && mode === 'training') this.trainingOnline();
    else if (onlineHere() && (!this.onlineReady || !this.onlineRun)) return void this.onlineSay(START_REFUSED, { key: 'online-start' });
    this.onlineReady = false;
    if (mode === 'training') this.onlineRun = null;
    this.onlineRun?.begin();
    // The run this start took its ticket for: ended by the server while the art loads below (HOR-7704), nothing plays.
    const ticketed = this.onlineRun;
    // Nothing goes into a run in the hand: it goes back where it came from.
    this.putBack();
    // Out of the camp, if she's coming from it (HOR-1129).
    this.leaveCamp();
    // A new run replaces the hero's saved one: a tier run under way is lost with it (HOR-558). The run goes now, not as
    // the new one is first saved (runSave.ts started): she was banked as it stood (HOR-2607), and banked from it again
    // it would hand back the tenth its tier's loss took. Tools of the Trade's start too (HOR-8625): it plays as a tier run
    // ('terror', this.crafting), and a saved Pit tier it ended was dropped free (settleTiers cleared it), where The
    // Siege's start costs it a tier death.
    if (!resume || mode === 'onward' || mode === 'start' || mode === 'siege' || (mode === 'terror' && this.crafting)) tierLost(this.save, kit.id, this.startRandom());
    // The training ground (HOR-3185) is no run: the saved run waits for CONTINUE as it was.
    if ((!resume || (mode !== 'resume' && mode !== 'training')) && savedRun(this.save, kit.id)) {
      dropRun(this.save, kit.id);
      writeSave(this.save);
    }
    if (mode !== 'terror') this.terrorDebug = false;
    if (mode !== 'terror') this.crafting = false;
    if (mode !== 'siege') this.siegeDebug = false;
    this.training = mode === 'training';
    // Whose run it is (HOR-2240): a new one is always the hero's; CONTINUE says (continueRun).
    if (mode !== 'resume') this.whose = 'hero';
    // What the run can start without waits till its opening is in (deferred.ts, HOR-201).
    opening.hold();
    this.state = 'loading';
    this.difficulty = resume?.difficulty ?? debugDifficulty() ?? difficulty;
    this.lookVersion++;
    const loading = Promise.all([loadClass(kit), loadHeroLook(kit, this.equippedOf(kit.id)), this.classArt.start(kit, resume ? [] : firstCardSkills(kit, this.difficulty))]);
    if (this.frontend) await this.frontend.loading(loading);
    else this.plainSelect().showLoading(kit.name);
    const [art, look] = await loading;
    // Online, the run ended by the server while its art loaded (HOR-7704: its batch refused, its silence with the line
    // gone on the loading screen, another device's start): onlineEnded took her to the camp, and the start goes no
    // further. It went on into a run with no ticket, which the server never heard of, as HOR-7693's PLAY AGAIN played:
    // the first save action naming one of its items loaded the server's save over the copy, the items and gold gone.
    if (onlineHere() && mode !== 'training' && (this.onlineRun !== ticketed || ticketed?.over)) return;
    this.kit = kit;
    // Her Forge items synced to the service's record again (HOR-6719): a save played on elsewhere meanwhile (another
    // device, an older copy), or a try whose answer was lost, left one in a state the service replaced, and a player
    // going from tier to tier never passes the camp's sync, so every run in it was refused (live, 5 Nov). Once she's the
    // kit: her mercenary's gear is read by it (campMercLevel), which on the first run of a page wasn't set before. At
    // most every FORGE_RESYNC_MS (the review of 5 Nov: a look an item each run, tier after tier, near the service's
    // hourly bucket for an address many players share); the camp's always.
    if (performance.now() - (this.forgeSynced[kit.id] ?? -Infinity) >= FORGE_RESYNC_MS) void this.syncForge(kit.id);
    // Classes extracted in layers wear their gear; any other draws its composite sheets, as does one whose layers
    // didn't load (loadHeroLook's null for a layered class: art.anims is empty then).
    this.heroLook = look ?? compositeLook(Object.keys(art.anims).length ? art.anims : await loadHero(kit), this.kit.id);
    keepOnly(this.heroLook);
    this.frontend?.hide();
    this.classSelect?.hide();
    document.body.classList.remove('no-run');
    if (resume) return this.resumeRun(resume, mode);
    this.reset();
    this.takeBoughtPotions();
    this.hcActBegan();
    // A fresh Nightmare or Hell run with no hero kept for it says why she's level 1 (HOR-532), once it's in play.
    this.freshStartNotice = freshStartLine(this.difficulty, !!keptHero(this.save, kit.id));
    // What the last run's build drew goes now: nothing shows it any more. A new run starts with no skill (HOR-420), or
    // with ?first='s; its first card's are in for it.
    this.classArt.keep([...this.build.skills.map((s) => s.id), ...firstCardSkills(kit, this.difficulty)], this.world, 0);
  }

  /** CONTINUE (HOR-314): the hero's saved run (or with `whose` a retired copy's playing out, HOR-2275), else a new one on Normal. */
  private continueRun(kit: Kit, whose: Whose = 'hero') {
    if (onlineHere() && !this.onlineReady) return void this.withTicket(this.onlineAsk(kit, { kind: 'continue', ...(whose !== 'hero' && { whose }) }), () => this.continueRun(kit, whose));
    const saved = savedRun(this.save, kit.id, whose);
    this.whose = saved ? whose : 'hero';
    // A saved tier run is under way again (HOR-558): leaving it unsaved now is a death.
    if (saved?.run.terror) {
      tierResumed(this.save, kit.id);
      writeSave(this.save);
    }
    return saved ? this.startClass(kit, saved.difficulty, saved) : this.startClass(kit);
  }

  /**
   * Starts the saved run over at the act it was in (resume.ts restoreRun), through D2's loading screen as between acts.
   * A run that can't be put back (it never should: the save is checked as it's read) is dropped for a new one.
   * 'onward' (HOR-465): `saved` is a snapshot, the hero as Baal fell, and the run goes on past him into the next
   * difficulty's Act I as CONTINUE TO NIGHTMARE does (enterNextDifficulty). It's a new run: the hero's saved run goes.
   * 'terror' (HOR-558): `saved` is a tier run's start (terror.ts tierStart), a new run too, into the offer's act.
   * Both new runs start with a new run's rerolls, skips and banishes (HOR-1015); a resumed run keeps what it had left.
   */
  private async resumeRun(saved: SavedRun, mode: StartMode = 'resume') {
    const onward = mode === 'onward';
    this.resuming = mode === 'resume';
    // How the run's acts' logs begin (beginActLog): read by the reset restoreRun makes.
    this.startingAs = mode;
    // And the size its art comes at (monsterBank.ts artScale, HOR-6842): Uber Tristram's at half on a phone, from the
    // first look the reset asks for, before the tier is put back (enterTier).
    if (saved.run.terror) this.nextArtScale = artScale(this.tierIsFinale(saved.run.terror));
    try {
      // Her belt takes Akara's potions before its act is saved: a kept hero's or a tier's start is a fresh run (HOR-3298),
      // and a resumed one takes them too, its saved run holding them as they go (HOR-5649).
      await restoreRun(this.runHost(), saved, { onward, newRun: mode !== 'resume', prepare: () => this.takeBoughtPotions(mode === 'resume') });
      if (onward || mode === 'start') this.runStart = 'saved hero';
      if (mode === 'terror' || mode === 'siege') this.runStart = 'terror';
      // A tier's start lays a dev build's ?chase and ?keys items too, as a new run's does.
      if (mode === 'terror' || mode === 'siege') this.layChase();
    } catch (error) {
      console.error(mode === 'resume' ? 'Could not resume the saved run' : 'Could not start as the hero who beat Baal', error);
      this.resuming = false;
      // The training ground that can't be put up (it never should): back to the camp, nothing lost.
      if (mode === 'training') {
        this.training = false;
        this.state = 'paused';
        return this.toMenu();
      }
      // A run of The Siege that can't start (it never should) costs nothing either (HOR-8155).
      if (onward || mode === 'start' || mode === 'siege') {
        // A start from her bank falls back to the difficulty's fresh start: her bank stays as it is for the next.
        if (onward) this.difficulty = nextDifficulty(saved.difficulty) ?? this.difficulty;
        this.reset();
        this.takeBoughtPotions();
        this.hcActBegan();
        return;
      }
      if (mode === 'terror') {
        // A tier run's start is lost, as a death's (it never should fail: the hero is checked as the save is read).
        if (!this.terrorDebug) tierLost(this.save, this.kit.id);
        this.reset();
        this.takeBoughtPotions();
        this.hcActBegan();
        return;
      }
      // The saved run is never dropped for a new one (HOR-591): it stays the hero's, and the main menu says it failed,
      // for CONTINUE to try again (art that didn't load on a bad line loads the next time). Left as Save and Exit leaves.
      tell(`resume:${++this.resumeFailures}`, RESUME_FAILED_NOTE);
      this.state = 'paused';
      this.leaveRun();
    } finally {
      this.resuming = false;
    }
  }

  /**
   * Tells the class art what the build needs: its skills, and the evolutions that are ready, so they're in when a chest
   * evolves them. What it no longer needs goes a little later (classes/art.ts).
   */
  private keepClassArt() {
    const { skills, passives } = this.build;
    const evolving: SkillId[] = [];
    for (const s of skills) {
      const evolution = SKILLS[s.id].evolution;
      if (evolution && s.level >= SKILLS[s.id].maxLevel && (passives[evolution.passive as PassiveId] ?? 0) > 0) evolving.push(evolution.into);
    }
    this.classArt.want(evolving);
    this.classArt.keep([...skills.map((s) => s.id), ...evolving], this.world);
  }

  /** Loads the art and sounds of what the hero's gear casts from other classes' kits (gearSkills.ts, HOR-171). */
  private borrowGearArt() {
    const { player } = this.world;
    // And her mercenary's skills (HOR-1680): the Amazon's Fire Arrow for a Sorceress's Rogue, as her gear's are lent.
    const merc = activeMerc(this.save, this.kit.id);
    // The Desert Mercenary's aura draws on him and strikes with the Paladin's art (HOR-1683), lent as gear's auras are,
    // and so do the auras on any mercenary's gear (HOR-3549).
    // And the curse overlays his gear's passives lay (HOR-5980: his Lower Resist's), and his picks' (HOR-8980: the
    // Rogue's Inner Sight's).
    const mercAuras = [...(merc?.type === 'desert' ? desertAuraArt(merc.record.picks) : []), ...mercGearAuraArt(merc?.record.worn), ...mercGearCurseArt(merc?.record.worn), ...mercSkillMissiles(merc?.type, merc?.record.picks)];
    const mercKits = [...mercSkillKits(merc?.type, merc?.record.picks), ...mercGearProcKits(merc?.record.worn)];
    // The states their gear casts draw D2's overlay on them, whatever the class (HOR-6468: Treachery's Fade).
    // And the curse overlays her own gear lays (HOR-9471: her Lower Resist's).
    const states = [...gearStateMissiles(player.gearSkills ?? {}), ...gearStateMissiles(gearTotals(merc?.record.worn ?? {})), ...gearCurseOverlays(player)];
    this.classArt.borrow([...gearSkillKits(player), ...mercKits], [...gearAuraMissiles(player), ...mercAuras, ...states]);
  }

  /**
   * The act's title card and music as it comes into view (behind its loading at the start, after the loading screen
   * between acts); the old banner without D2's fonts. `line`: the hero's line with it, unless the act is introduced
   * behind its loading (update's hold), where it waits for the run's first tick (actLine).
   */
  private introduceAct(index: number, farm = false, back = false, line = true) {
    if (this.world.training) {
      // The training ground (HOR-3185) is named as it's entered, as the farm is, under Act V's music.
      playMusic(`act${TRAINING_ACT + 1}`);
      this.hud.clearNotices();
      this.hud.banner(TRAINING_LABEL, 'unique', { key: 'area' });
      return;
    }
    if (farm && this.world.terror && !this.world.tristram) {
      // The Cow tier (HOR-551): the tier's card, the farm in place of an act, its affixes under it.
      playMusic(COW_MUSIC);
      const terror = this.world.terror;
      if (!this.actCard) return void this.hud.banner(`TERROR TIER ${terror.tier} · ${FARM_NAME}`, 'unique', { key: 'area' });
      this.hud.clearNotices();
      const affixes = affixNames(terror.affixes);
      this.actCard.show({ numeral: '', name: FARM_NAME, zone: '', tier: `TERROR TIER ${terror.tier}`, ...(affixes.length && { affixes }) });
      return;
    }
    if (farm && this.world.tristram) {
      // Tristram (HOR-1634) is named as it's entered, as the farm is, under D2's Tristram music.
      playMusic('tristram');
      this.hud.clearNotices();
      this.hud.banner(TRISTRAM_NAME, 'unique', { key: 'area' });
      return;
    }
    if (farm) {
      // The Secret Cow Level (HOR-215) has no act card: D2 names the area as it's entered, under its own music.
      playMusic(COW_MUSIC);
      this.hud.clearNotices();
      this.hud.banner(FARM_NAME, 'unique', { key: 'area' });
      return;
    }
    const act = ACTS[index];
    playMusic(`act${index + 1}`);
    // Back from the farm (HOR-375), into the act the hero left: its music, no card.
    if (back) return;
    // A Terror tier's (HOR-558) names its tier over the act, and its affixes under it (HOR-548).
    const terror = this.world.terror;
    // The Siege's names itself and the tier its clock stands at (HOR-8682's review: it said the Pit's "TERROR TIER 7").
    const siege = this.world.siege;
    const tier = siege
      ? `${siege.infernal ? 'THE INFERNAL SIEGE' : 'THE SIEGE'} · TERROR ${siegeTier(siege, this.world.time)}`
      : !terror
        ? undefined
        : terror.replay
          ? `TERROR TIER ${terror.tier} · REPLAY`
          : `TERROR TIER ${terror.tier}`;
    const affixes = terror ? affixNames(terror.affixes) : [];
    if (this.actCard) {
      // The card goes where the banner and a chest's haul show: any still up from the act before give way.
      this.hud.clearNotices();
      this.actCard.show({ ...act, ...(tier && { tier }), ...(affixes.length && { affixes }) });
    }
    else this.hud.banner(tier ? `${tier} · Act ${act.numeral}: ${act.name}` : `Act ${act.numeral}: ${act.name}`);
    // The hero's line on entering the act's wilderness, where D2 has one (the Blood Moor, the Bloody Foothills).
    if (line) this.speakLater(actMoment(index, 'Enter'), ACT_LINE_DELAY);
    // A phone's lighter start, after a session that ended in a run (HOR-1249): said once, once the act's card has gone.
    const lighter = takeLighterLine();
    // Once the act's card has gone, on the run's clock but out of its timers (HOR-1655, HOR-7085): a device's own notice,
    // which never moves the run, held with it while it stands and dropped with it when she leaves (tick).
    if (lighter) this.lighterLine = { text: lighter, world: this.world, at: this.world.time + ACT_CARD_SECONDS };
  }

  /** The line an act introduced behind its loading still owes (introduceAct's `line`), as the run's first tick steps. */
  private actLine(index: number, farm = false) {
    if (!this.world.training && !farm) this.speakLater(actMoment(index, 'Enter'), ACT_LINE_DELAY);
  }

  /** The hero's own line for `moment` (voice.ts) `delay` seconds of game time from now, if D2 has one. */
  private speakLater(moment: VoiceMoment | null, delay: number) {
    const world = this.world;
    if (moment) schedule(world, delay, () => speak(world.player.cls, moment));
  }

  /**
   * A run starts with none of the screens before it: one left open from the camp shuts before the run's log begins
   * (HOR-8710: its close, logged at the run's first tick, was pressed on a screen its replay never showed), and a trade
   * window's scope left over goes with them (HOR-8953), as the camp drops it (layCamp). "Terror N+1" starts the next
   * tier with no camp between (HOR-8286): a scope kept from a window the tier before stayed on, and a server's answer
   * drew its window again over the run on the page alone (onlineRedraw).
   */
  private shutScreens() {
    this.hud.closeScreens();
    this.trade = null;
  }

  private reset() {
    // The run before's last log ends with it; this run's acts begin from the save as it starts (HOR-7086).
    this.finishInputLog();
    // Before the save's sealed: a close puts back what's in hand.
    this.shutScreens();
    this.runStartSave = this.recordInput || this.onlineRun ? sealedJson(this.save) : null;
    this.runStartMode = this.startingAs ?? 'fresh';
    this.startingAs = null;
    this.runLogs = [];
    this.cowTrip.stop();
    this.walkTarget = null;
    lightBarTarget(this.barTarget, null);
    this.barTarget = null;
    this.runOver = false;
    this.leaveSmith();
    this.shards.remove();
    this.clearing = null;
    this.hud.noticesClearOf(null);
    // A run ended in Tristram (HOR-2032): its map goes with the old world.
    this.leaveTristramMap();
    this.runId++;
    this.veil.clear();
    // What the hero sold to Charsi before is hers now, as D2's is once you leave the game (HOR-261). Not for the training
    // ground (HOR-3185), which is no game of D2's.
    if (!this.training) expireSold(this.save, this.kit.id);
    // A new run replaces the hero's saved one (HOR-314); a resumed run is that one, saved again as its act begins. A Cow
    // run (HOR-375) is a visit of its own: the saved run waits for CONTINUE as it was. So does the training ground.
    if (!this.training) this.runSaver.started(this.kit.id, this.resuming, this.whose);
    this.thiefRolled = this.resuming;
    this.krampusRolled = this.resuming;
    this.thiefChase = null;
    this.cowPortal = null;
    this.continuedAt = null;
    this.won = null;
    this.tierClock = new TierClock();
    // What the hero has open as the run begins, for the clear that opens more to say so (openExits, HOR-8740).
    this.unlocksAt = this.kit ? { craft: craftUnlocked(this.save, this.kit.id), infernal: infernalOpen(this.save, this.kit.id) } : null;
    // The diagnostics' death line is this run's from now on, not an earlier run's in the same page (HOR-1285).
    this.lastDeath = null;
    this.runStart = this.resuming ? 'resumed' : 'fresh';
    // D2's first skill point (HOR-420): the run's first card, at once. A saved run put back has its own (setRun).
    this.slotPicks = ['first'];
    this.afterBaal = null;
    this.purse.started();
    this.deposits.reset();
    // Under way until its end restocks Charsi (HOR-324); a resumed run's clock is set after this, and kept as it hides.
    if (!this.training) runUnderway(this.save, this.kit.id, this.difficulty, 0);
    // The Horadric Codex's bad luck (HOR-2581, codexDrop.ts): the runs since the last one; a fresh run counts one more
    // till one drops. A run put back (CONTINUE) is the same run, and the training ground none.
    const codexDry = this.save.codexDry ?? 0;
    if (!this.resuming && !this.training) this.save.codexDry = codexDry + 1;
    if (!this.training) writeSave(this.save);
    this.clearLayer();
    for (const child of this.labels.removeChildren()) child.destroy();

    const hero = new HeroView();
    if (!this.heroLook.anims[this.kit.modes.idle]) hero.showStill(this.art.player);
    this.layer.addChild(hero);

    this.build = newBuild(this.kit, this.difficulty);
    this.level = 1;
    this.debugSlots();
    // Charsi's extra rerolls, skips and banishes, and her attribute points.
    applyRunPowerUps(this.save, this.build);
    // All worn gear goes on, but only what her level reaches works (HOR-451): the rest comes on as she levels.
    // None of the run before's boons (charmsFor, HOR-8788): this.world is still its world till newWorld below, and PLAY
    // AGAIN after a Siege death or its gate's fall starts here with no camp between. A saved run's come back with setRun.
    const charms = this.charmsFor(this.kit.id, false);
    const player = this.makePlayer(hero, this.kit.id, undefined, charms);
    this.gearOn = activeGear(this.equippedOf(this.kit.id), player.level, this.kit.id);
    this.charmsOn = charms;
    this.gearOnTotals = gearTotals(this.gearOn, this.charmsOn);
    this.gearOnSockets = socketsWorn(this.gearOn);
    // Monster types on the run's difficulty, before the director spawns any.
    useDifficulty(this.difficulty);

    // An online run's seed is the server's (HOR-7089, its ticket).
    this.world = this.newWorld(player, this.onlineRun?.ticket.seed);
    // Cain's quests follow the run (HOR-1633); one begun where they don't count is tainted for good, and a saved run's
    // taint comes back with it (setRun). Never an online run's from its page (HOR-8181): its replay, which proves it, always
    // counts (tools/replay/play.ts), whatever the page's address or build. A page that didn't (a play parameter in its
    // address, a browser under automation, a dev build) held no Rakanishu or Treehead for the Search for Cain and dropped
    // no shard where its replay did, and the honest run parted from its replay at his spawn.
    this.tainted = !this.onlineRun && !this.harnessCounts && !cleanPage(location.search, import.meta.env.DEV, navigator.webdriver === true);
    // A Hardcore run checks in with the leaderboard (HOR-3540): its ticket on her life record, the run never waiting.
    attempt('hardcore: the check-in', () => this.hcCheckIn());
    // None of Cain's quests in the training ground (HOR-3185): its dummies are no act's monsters.
    if (!this.training) this.world.quests = new QuestRun(this.questHost());
    // Krampus felled with his loot (HOR-9088): a stolen present back, as the shards are taken (shardHost take): never in a
    // run that counts for none, but a dev build's trying him with ?christmas.
    this.world.krampusFell = () => {
      if (this.tainted && !(import.meta.env.DEV && DEBUG.christmas)) return;
      const took = takePresent(this.save);
      // Every present back, the Mask's, the Lash's and the Hide's twelve too (HOR-9177, HOR-9184, HOR-9188): nothing
      // changes, no word of them.
      if (!took) return;
      writeSave(this.save, true);
      this.hud.banner(presentLine(took.found, PRESENTS_WANTED), 'unique', { key: 'krampus' });
      if (took.found === 1 || took.found === PRESENTS_WANTED) this.hud.flashQuests(true);
    };
    this.world.codex = {
      dry: codexDry,
      found: false,
      onFound: () => {
        this.save.codexDry = 0;
        writeSave(this.save);
        // Online, the server hears of it (HOR-7684): a Codex picked up and read before the next batch is in no save it holds.
        this.onlineRun?.event('codex');
      },
    };
    loadSounds((key) => key === 'quest.done');
    // ?mana (HOR-570): the overdrive pool, full; ?manakit, the harness's builds for tuning it, add their speed.
    if (DEBUG.mana) {
      for (const [scale, value] of Object.entries(DEBUG.manaScales)) if (value) OVERDRIVE[scale as keyof typeof OVERDRIVE] = value;
      this.world.mana = newOverdrive(this.heroMana(player).maxMana, DEBUG.manaKit);
    }
    // ?manakit's Faster Cast Rate, into her one total as gear's (fcr.ts, HOR-746).
    if (DEBUG.manaKit) addFcr(player, MANA_KIT_FCR);
    // ?first= (config.ts): the first card taken as that skill, for the video and terrain tools.
    if (this.takeDebugFirst()) this.slotPicks = [];
    this.layout();
    // The training ground's dummies (HOR-3185), round where she stands, before the Director, which raises them.
    if (this.training) this.world.training = newTraining(player, this.world.terror?.tier);
    this.removeTrainer();
    this.director = new Director(this.world);
    const { area } = this.enterAct();
    void this.ground.setArea(this.floorOf(area));
    this.scenery.reset(this.world, area.scenery);
    this.buildFullAt = null;
    this.xp = 0;
    this.pendingLevelUps = 0;
    this.redraftOwed = 0;
    this.pendingChests = [];
    this.castRest = Infinity;
    this.deathTime = null;
    this.ravenFell = false;
    // Kashya's list rolls new names after each of the class's runs, as D2's does each game.
    this.hireNames.clear();
    this.bringMerc();
    this.borrowGearArt();
    this.startCowLevel();
    this.layChase();
    this.state = 'playing';
    this.syncRunActive();
    this.warmHero();
    this.tellMuted();
    // A save that can't be written (HOR-591; a save with the Warlock on a game without him, HOR-4429) is said as the run
    // begins too, not from Act II's travel alone: a run that never leaves Act I, a Hardcore death in it, met no word.
    if (!saveWritable()) this.hud.banner(unwritableLine(), 'rare', { key: 'unsaved', ms: 10000 });
    performance.mark('d2s:run');
  }

  /**
   * The first run of a page that opens muted says so (HOR-5022): the mute is saved, so a player who pressed M once met
   * a silent game in every later session with nothing on screen to say why, and reported "no sound".
   */
  private tellMuted() {
    if (this.mutedTold || !isMuted()) return;
    this.mutedTold = true;
    this.hud.banner(mutedLine(TOUCH, keyOf('mute')), 'normal', { key: 'mute' });
  }

  /** ?chase (dev builds only, config.ts): the ubers' Hellfire Torch, Annihilus and Standard of Heroes beside the hero. */
  private layChase() {
    if (!import.meta.env.DEV) return;
    const { x, y } = this.world.player;
    if (DEBUG.chase) {
      const chase = [makeUberCharm('Hellfire Torch', MAX_ITEM_LEVEL), makeUberCharm('Annihilus', MAX_ITEM_LEVEL), standardItem()];
      chase.forEach((item, i) => layItem(this.world, item, x + 24 * (i - 1), y + 20));
    }
    // ?keys (config.ts, HOR-6157): one of each key beside her too, for their counts to be walked onto.
    if (DEBUG.keys) KEY_CODES.forEach((code, i) => layItem(this.world, pandemoniumItem(code, newId()), x + 24 * (i - 1), y - 30));
  }

  /**
   * The class's mercenary into the run (HOR-1680, merc.ts): the one fighting for it, alive or fallen; with ?merc=rogue
   * (the harness's), a Rogue hired for it first. He joins at his type's level, and his fall is written as it happens.
   */
  private bringMerc() {
    const cls = this.kit.id;
    if (DEBUG.merc && debugHire(this.save, cls, DEBUG.merc, DEBUG.mercPicks)) writeSave(this.save);
    if (DEBUG.mercRanks) debugMercRanks(this.save, DEBUG.mercRanks);
    if (DEBUG.mercGear) debugMercGear(this.save, cls);
    const merc = activeMerc(this.save, cls);
    if (!merc || !BUILT.includes(merc.type)) return;
    bringMerc(this.world, {
      type: merc.type,
      name: merc.record.name,
      picks: merc.record.picks,
      dead: !!merc.record.dead,
      worn: merc.record.worn,
      wares: mercWares(this.save),
      onDeath: () => {
        mercFell(this.save, cls);
        writeSave(this.save);
      },
      // Up again on his own (HOR-8762): the save forgets his death, as a resurrection's does.
      onBack: () => {
        mercRose(this.save, cls);
        writeSave(this.save);
      },
    });
    // Her look and sounds come as they load; a placeholder stands in till then, or for good without the files.
    const world = this.world;
    void loadMercLook(merc.type, merc.record.picks).then((look) => dressMerc(world, look));
  }

  /** A new world round `player`, empty: a run's (reset) or the camp's (layCamp). */
  private newWorld(player: Player, seed = runSeed()): World {
    // The run's field policy, fixed as it starts (HOR-1650, monsterBank.ts FieldPolicy): the device's own, or ?field's.
    this.bank.field = DEBUG.field ?? DEVICE_FIELD;
    // Its art at full size, but in a phone's Uber Tristram (resumeRun, HOR-6842), the class's summons and forms too
    // (HOR-8264).
    this.bank.scale = this.nextArtScale;
    this.classArt.setScale(this.nextArtScale, this.world);
    this.nextArtScale = 1;
    // Lockstep with ?lockstep, and in every online run (HOR-7090): the server replays it in Node with none of the art,
    // so nothing that plays may wait on what this machine's art bank holds.
    const lockstep = DEBUG.lockstep || !!this.onlineRun;
    this.bank.lockstep = lockstep;
    // And its scenery: where the field's obstacles, rooms, shrines and wells lie never waits on their pictures (HOR-7086).
    this.scenery.lockstep = lockstep;
    timeLockstep(lockstep);
    // A new world's drawing starts at its first tick (HOR-1649).
    this.heroBefore = null;
    this.tickCarry = 0;
    // Its own random numbers from the run's seed (HOR-1647), drawn by everything that plays from now on.
    const random = new SimRandom(seed);
    useSimRandom(random);
    const world: World = {
      difficulty: this.difficulty,
      // Her stat points stop at D2's for the furthest difficulty she has opened (upgrades.ts statPointsRoom, HOR-2988).
      tomesReached: tomesReached(this.save, this.kit.id),
      clearOfProps: (x, y, room, reach) => this.onStreet(reach ? this.scenery.reachableSpot(x, y, reach, Math.max(room ?? 0, reach.radius)) : this.scenery.openSpot(x, y, room)),
      aroundProps: (e, to) => this.scenery.aroundProps(e, to),
      element: null,
      // The Shattered Light's seed (HOR-3194): a resumed run's own comes back with it (setRun). From the run's seed, but
      // apart from its stream (HOR-1647): a seeded run plays out as it did before the shards.
      light: rollSeed(random.apart(0x5ad1e7)),
      time: DEBUG.start,
      kills: 0,
      gold: 0,
      player,
      enemies: [],
      projectiles: [],
      rings: [],
      zones: [],
      flashes: [],
      missiles: [],
      corpses: [],
      hostiles: [],
      remains: [],
      afflictions: newPlayerAfflictions(),
      timers: [],
      pickups: [],
      // The run's own, empty at the start, as deep as the belt the hero wears; only with D2's control panel to show it.
      belt: this.ui ? newBelt(beltRows(this.equippedOf(this.kit.id).belt?.base)) : null,
      gemCount: 0,
      act: 0,
      actStart: 0,
      boss: null,
      actBoss: null,
      events: [],
      carry: (item) => this.carry(item),
      loot: (item) => this.loot(item),
      lacks: (item) => lacks(this.save, item),
      keeps: (item) => filterKeeps(this.save.lootFilter, item, suitsClass(item, this.world.player.cls)),
      sell: (item) => this.autoSell(item),
      tellFull: () => this.tellFull(),
      reaching: null,
      grid: new SpatialGrid(48),
      layer: this.layer,
      stage: this.app.stage,
      labels: this.labels,
      art: this.art,
      monsters: this.bank,
      // The run's view (HOR-1650): the screen's as it starts, then whatever a tick's turn says it became (sampleIntent).
      view: this.startView(),
      random,
      runIds: newRunIds(),
    };
    // The hero's own gear and inventory enter the run, named by run ids as drops are (HOR-1647).
    for (const item of Object.values(this.equippedOf(player.cls))) if (item) enterRun(world, item);
    for (const item of this.inventoryOf(player.cls)) enterRun(world, item);
    // An online run's items take their ids' time from the run's own clock, never this machine's (items.ts useIdClock).
    const ticketTime = this.onlineRun?.ticket.now;
    useIdClock(ticketTime === undefined ? null : () => ticketTime + world.time * 1000);
    return world;
  }

  /**
   * The Secret Cow Level's part in Act I (HOR-215, HOR-375, cowLevel.ts), each time a run comes into it: where Griswold
   * falls, a hero carrying Wirt's Leg finds the cow portal, the leg used up as she walks in (HOR-5909); one carrying none finds the leg.
   */
  private startCowLevel() {
    const cls = this.kit.id;
    this.griswold = new Griswold(
      // ?cow: the portal whatever the hero carries (config.ts).
      // A leg she put down on this run's floor is hers too (HOR-6314).
      () => (DEBUG.cow ? 'portal' : griswoldFind(this.save, cls, this.world)),
      (x, y) => this.openCowPortal(x, y),
    );
    this.startSearch();
  }

  /**
   * The Search for Cain's part in Act I (HOR-1634, cainSearch.ts), each time a run comes into it: where Treehead falls, the
   * Tree of Inifuss and its Scroll; where Rakanishu falls, for the Key carried, the Cairn Stones. Only in a run that
   * counts (quests.ts cleanPage), or under ?inifuss. A Terror tier of Act I plays it as Hell's (HOR-2230: a tier runs on
   * Hell), so a hero who lives in the tiers needn't replay Hell to free Cain; the Moo Moo Farm never (SearchWatch).
   */
  private startSearch() {
    this.search?.remove();
    this.searchGoal = null;
    this.parkedCowPortal = null;
    const world = this.world;
    const cls = this.kit.id;
    const plays = () => !this.tainted || DEBUG.inifuss !== null;
    this.giveSearchItem();
    this.search = new SearchScene(world, this.scenery.questArt(), {
      tree: () => plays() && treeFor(this.save, cls, world.difficulty),
      stones: () => plays() && stonesFor(this.save, cls, world.difficulty),
      layScroll: (x, y) => layItem(world, searchItem('inifuss'), x, y),
      clearSpot: (spot) => this.clearSpot(spot),
      stoneReach: (x, y) => stoneReachable(this.scenery.reachableSpot(x, y, world.player, world.player.radius), x, y, world.player.radius),
      crowded: (x, y) => this.scenery.standingNear(x, y, 220),
      gibbetAt: () => this.tristramMap?.gibbet ?? null,
      banner: (text) => this.hud.banner(text, 'unique'),
      speak: (moment) => speak(cls, moment as VoiceMoment),
      freed: () => this.cainFreed(),
      gone: () => this.cainGone(),
    }, this.scenery.questRoom());
  }

  /** ?inifuss=scroll or ?inifuss=key (config.ts): the hero is given that item, in the camp or a run, if she has neither. */
  private giveSearchItem() {
    const kind = DEBUG.inifuss === 'scroll' ? 'inifuss' : DEBUG.inifuss === 'key' ? 'key' : null;
    const cls = this.kit.id;
    if (!kind || owned(this.save, cls, 'inifuss') || owned(this.save, cls, 'key')) return;
    const bag = (this.save.inventoryByClass[cls] ??= []);
    const item = searchItem(kind);
    const cell = roomFor(bag, item, INVENTORY);
    if (!cell) return;
    put(bag, item, cell);
    writeSave(this.save);
  }

  /**
   * Cain steps out of his gibbet in Tristram (HOR-1634): the Search for Cain completes through the quest engine at once
   * (quests.ts QuestRun.cainFreed: on the run's difficulty and every easier one, the first rescue freeing him for every
   * hero, and each tier's completion its chime and gold line, questCompleted), and the Key is used up. A run that
   * doesn't count (?inifuss) only reports it: the chime and the quest's name come all the same, for the test to see.
   */
  private cainFreed() {
    const world = this.world;
    world.quests?.cainFreed(world);
    useKey(this.save, this.kit.id);
    writeSave(this.save, true);
    if (!this.tainted) return;
    play('quest.done');
    this.hud.banner('The Search for Cain', 'unique');
  }

  /** Cain is through his own portal: Tristram ends as the farm does, its portal back to Act I on its way (HOR-1634). */
  private cainGone() {
    if (this.world.tristram && !this.clearing) this.world.events.push({ type: 'actCleared' });
  }

  /** Into Tristram (HOR-1634): the cow portal, if one waits, is put aside to open again as she comes back. */
  private parkCowPortal() {
    const cow = this.cowPortal;
    if (!cow) return;
    this.parkedCowPortal = { x: cow.portal.x, y: cow.portal.y };
    this.closeCowPortal();
  }

  /** Back from Tristram: the cow portal she left waiting opens again near her, open already. */
  private unparkCowPortal() {
    const at = this.parkedCowPortal;
    this.parkedCowPortal = null;
    if (!at) return;
    const spot = this.clearSpot(at);
    this.cowPortal = { portal: new Portal(this.world, spot.x, spot.y), at: this.world.time - PORTAL_OPENING };
  }

  /** `spot`, moved out of any blocking prop (HOR-721): a portal or a smith inside a statue can't be walked up to. */
  private clearSpot(spot: { x: number; y: number }) {
    return this.onStreet(this.scenery.openSpot(spot.x, spot.y, PORTAL_ROOM));
  }

  /** `spot`, or in Tristram's map (HOR-2032) the nearest of its streets to it: nothing lands in a wall or past its edge. */
  private onStreet(spot: { x: number; y: number }) {
    return this.world?.walls ? this.world.walls.nearestOpen(spot.x, spot.y) : spot;
  }

  /**
   * Into Tristram (HOR-2032): D2's map laid round the hero behind the loading screen, its way in on her tile, and she
   * stands at it, where D2 puts a hero who comes into the level; its walls hold her and the monsters to its streets
   * (World.walls), its fires light them.
   */
  private layTristramMap(art: TristramArt) {
    this.leaveTristramMap();
    const world = this.world;
    const view = new TristramView(art, world);
    this.tristramMap = view;
    world.walls = view.walls;
    world.player.x = view.arrival.x;
    world.player.y = view.arrival.y;
    this.tristramClear = { ...view.arrival };
    this.walkHeadway.clear();
    this.lighting.fixed = view.lights;
  }

  /**
   * Uber Tristram's run begins (HOR-6185): D2's map round her, laid without the Search's gibbet, and where it stands the
   * spot its three come to (World.finaleAt); without the map, Act I's grass and a spot a little ahead of her.
   */
  private layFinale(map: TristramArt | null) {
    const world = this.world;
    if (map) this.layTristramMap(map);
    const at = this.tristramMap?.gibbet ?? { x: world.player.x, y: world.player.y - 320 };
    world.finaleAt = world.walls ? world.walls.nearestOpen(at.x, at.y) : at;
  }

  /** Tristram's map as the automap reads scenery (automap.ts AutomapScenery): its walls, and D2's cels for its tiles. */
  private tristramScenery(view: TristramView): AutomapScenery {
    return { laidOut: 0, landmarks: () => view.landmarks(), rooms: () => [view.room] };
  }

  /**
   * The camp as the automap reads scenery (HOR-2435): D2's town cels by its DS1 (HOR-2726), its walls outlined where an
   * extraction from before them has none.
   */
  private campScenery(view: CampView): AutomapScenery {
    return { laidOut: 0, landmarks: () => view.landmarks(), rooms: () => [view.room] };
  }

  /** Out of Tristram's map (back to Act I, a new run, the camp): it goes, and its art with it. */
  private leaveTristramMap() {
    const view = this.tristramMap;
    if (!view) return;
    this.tristramMap = null;
    view.remove();
    if (this.world?.walls === view.walls) delete this.world.walls;
    this.lighting.fixed = [];
    this.ground.view.visible = true;
    unloadTristram();
  }

  /**
   * A frame in Tristram's map: its loops and walls; and a hero a skill took into a wall or past its edge (a teleport, a
   * leap) is put back where she last stood clear of them.
   */
  private updateTristramMap(dt: number) {
    const view = this.tristramMap!;
    const { player } = this.world;
    if (view.walls.blocked(player.x, player.y)) {
      const back = view.walls.blocked(this.tristramClear.x, this.tristramClear.y) ? view.walls.nearestOpen(player.x, player.y) : this.tristramClear;
      player.x = back.x;
      player.y = back.y;
    }
    this.tristramClear = { x: player.x, y: player.y };
    view.update(player, dt);
  }

  /**
   * Where Griswold fell, the red portal to the Moo Moo Farm, for the leg the hero carries (HOR-375). The leg stays hers
   * until she walks in (enterCowPortal, HOR-5909): it closes with Act I's boss, so one used up here was lost to a player
   * who meant to finish the act first. Never in a Terror tier (HOR-8623, cowLevel.ts griswoldFind; pit.ts plainTier, whatever the Pit's switch), ?cow's neither: inside,
   * the tier's `terror` made the farm the old Cow tier, and the Cow King's fall cleared the tier without Andariel.
   */
  private openCowPortal(x: number, y: number) {
    const world = this.world;
    if (plainTier(world)) return;
    if (!carriesLeg(this.save, world.player.cls) && !DEBUG.cow) return;
    // A few strides off Griswold's body, away from what he dropped, as an act's portal opens (HOR-489).
    const spot = this.clearSpot(portalSpot({ x, y }, this.lootAround({ x, y }), this.sight()));
    this.cowPortal = { portal: new Portal(world, spot.x, spot.y), at: world.time };
    play('portal.open');
    this.hud.banner(`A portal to ${FARM_NAME.replace(/^The /, 'the ')} has opened`, 'unique');
  }

  /**
   * Into the cow portal (HOR-375): the leg is used up now (HOR-5909), and the farm is on its way. One she no longer
   * carries (dropped at her feet while the portal stood) closes it instead.
   */
  private enterCowPortal() {
    if (!useLeg(this.save, this.world.player.cls) && !DEBUG.cow) {
      this.closeCowPortal();
      return;
    }
    writeSave(this.save);
    void this.travel('farm');
  }

  /** The cow portal closes (Act I's boss has fallen, or the run moves on). */
  private closeCowPortal() {
    this.cowPortal?.portal.remove();
    this.cowPortal = null;
  }

  /** The area's floor, or its stand-in while the extraction doesn't have it (the Moo Moo Farm's, HOR-215). */
  private floorOf(area: Area) {
    return area.standIn && !this.ground.has(area.floor) ? area.standIn : area.floor;
  }

  /** The gear `cls` wears: each class its own, like D2's characters. */
  private equippedOf(cls: ClassName): Equipped {
    return (this.save.equippedByClass[cls] ??= {});
  }

  /** What `cls` carries: each hero its own inventory, the stash between them (HOR-145). */
  private inventoryOf(cls: ClassName): Item[] {
    return (this.save.inventoryByClass[cls] ??= []);
  }

  /**
   * The charms that count for `cls` (HOR-1367): its Charms window's, one Gheed's Fortune (items.ts workingCharms). With
   * `boons`, in a run of The Siege its boons too. A hero made for a new world (a run's start, the camp) takes none
   * (HOR-8788): this.world is still the run before's then, and PLAY AGAIN on a Siege death or gate screen started the next
   * run wearing the last one's boons on the page alone, its replay parting at act 2's first check.
   */
  private charmsFor(cls: ClassName, boons = true): Item[] {
    const own = workingCharms(charmsOf(this.save, cls));
    if (!boons) return own;
    // And in a run of The Siege its boons, as one charm of their own (HOR-8155, boons.ts boonCharm): they end with it.
    const held = !this.camp && this.world?.player?.cls === cls ? this.world.siege?.boons : undefined;
    const charm = held ? boonCharm(held) : null;
    return charm ? [...own, charm] : own;
  }

  /**
   * A fresh hero of `cls` (the class playing, unless a trade window shows another's) with Charsi's upgrades, Cain's gifts and its
   * `gear` (by default all it wears) as far as it works at level 1 (HOR-451).
   */
  private makePlayer(sprite: HeroView, cls: ClassName = this.kit.id, gear: Equipped = this.equippedOf(cls), charms: Item[] = this.charmsFor(cls)): Player {
    const player = newPlayer(cls, sprite);
    applyPowerUps(this.save, player);
    this.ranksMadeWith.set(player, Object.fromEntries(POWER_UP_IDS.map((id) => [id, rankState(this.save, id).effective])));
    // Cain's gifts (HOR-1636): the class's, outside the build, in every run of it.
    applyGifts(player, cainGifts(this.save, cls), 1);
    // Skill modifiers (HOR-2581): the class's, in every run of it, as Cain's gifts are.
    player.skillMods = skillModsOf(this.save, cls);
    // The gear's skills the player rested (HOR-4539), as her class's.
    player.restedGear = gearRested(this.save, cls);
    applyGear(player, gearTotals(activeGear(gear, player.level, cls), charms), 1);
    // Its auras, which a run's frames wear on her, at once for the camp's and the menus' numbers (HOR-4454): Dream's
    // Holy Shock on her blows, gear's Might lifting her.
    wearGearAuras(player);
    syncPassives(player, {});
    player.life = player.maxLife;
    return player;
  }

  /**
   * Gives the run's hero what its worn gear gives, once that has changed (gear put on or taken off, the harness's
   * setGear, or a level that reaches a worn item's Required Level, HOR-451): the old totals come off and the new ones go
   * on, so nothing is counted twice. Returns what came on.
   */
  private refreshGear(): Item[] {
    const player = this.world?.player;
    if (!player) return [];
    const now = activeGear(this.equippedOf(player.cls), player.level, player.cls);
    // And the Charms window's (HOR-1367), moved into or out of it.
    const charms = this.charmsFor(player.cls);
    const slots = Object.keys({ ...now, ...this.gearOn }) as EquipSlot[];
    const sameCharms = charms.length === this.charmsOn.length && charms.every((item, i) => item === this.charmsOn[i]);
    // The same items can hold other jewels: one socketed into a worn item, or replaced in it, changes it in place (HOR-6221).
    const sockets = socketsWorn(now);
    if (sameCharms && slots.every((slot) => now[slot] === this.gearOn[slot]) && sockets === this.gearOnSockets) return [];
    const on = this.wornTotals();
    const totals = gearTotals(now, charms);
    const was = new Set(Object.values(this.gearOn));
    // Removing the old totals would clamp life to the gear-less maximum, so restore it afterwards.
    const life = player.life;
    applyGear(player, on, -1);
    applyGear(player, totals, 1);
    this.gearOnTotals = totals;
    this.gearOnSockets = sockets;
    this.charmsOn = charms;
    // Its auras: a run's next frame wears them, the camp's none (HOR-4454).
    if (this.camp) wearGearAuras(player);
    // The passives its +skills raise go with it (HOR-386).
    if (this.build) syncPassives(player, this.build.passives);
    player.life = Math.min(life, player.maxLife);
    this.gearOn = now;
    this.borrowGearArt();
    return Object.values(now).filter((item) => !!item && !was.has(item)) as Item[];
  }

  private tick(seconds: number) {
    // The screen stays on while a run plays, its level-up's cards too, and sleeps as ever paused, in the camp or the
    // menus (HOR-7521).
    keepScreenAwake(!!this.world && !this.camp && (this.state === 'playing' || this.state === 'levelUp'));
    if (!this.world) return; // still on the character select
    this.syncWeaponSet();
    // The display went while the run was in play, or came in through the portal: it holds, with no menu (HOR-900).
    if (this.displayHeld) this.holdQuietly();
    this.layout();
    if (this.padPicked && performance.now() > this.padPicked.until) {
      this.padPicked = null;
      this.hud.pickSkill(null);
    }
    if (this.updateNotice && this.state === 'playing') {
      this.hud.banner(`Build ${this.updateNotice} is ready to install from the main menu`, 'rare', { key: 'update', ms: 8000 });
      this.updateNotice = null;
    }
    // A second in, past the act's card coming up (introduceAct clears the notices for it), so it shows under the card.
    if (this.freshStartNotice && this.state === 'playing' && this.world.time >= 1) {
      this.hud.banner(this.freshStartNotice, 'normal', { key: 'fresh-start', ms: 10000 });
      this.freshStartNotice = null;
    }
    this.releaseSojLines();
    // A slow frame plays in steps of at most MAX_DT, so the game keeps its pace down to 5 fps (config.ts frameSteps):
    // what isn't the run (the camp, gear falling while the character screen holds it).
    const { steps, dt } = frameSteps(seconds);
    const skillsOpen = this.hud.skillsOpen || this.hud.questLogOpen;
    if (skillsOpen && !this.skillsWereOpen) this.input.release();
    this.skillsWereOpen = skillsOpen;
    // A run's frame needs a run: 'playing' over the camp, or before any run, is put right first (HOR-2517).
    const playable = this.state === 'playing' && this.strayPlay();
    // The skill list (T) and the Quest Log (Q, HOR-1637) are read with the game held, as D2's single player holds for
    // its panels (HOR-166).
    const stepping = playable && !skillsOpen;
    // The run steps in fixed ticks (HOR-1649, config.ts TICK), whatever the screen's rate: the frame's time adds to
    // what the last frames left, and each whole tick it holds plays. Held, nothing carries over to burst on resuming.
    // Let go after standing (a level-up's cards, a pause, a menu): what moved meanwhile is drawn where it stands, not
    // between two ticks from before it stood (HOR-7085).
    const resumed = stepping && !this.wasStepping;
    if (resumed) {
      this.interpolation.reset();
      this.heroBefore = null;
    }
    this.wasStepping = stepping;
    const line = this.lighterLine;
    if (line && (line.world !== this.world || (this.state === 'playing' && this.world.time >= line.at))) {
      this.lighterLine = null;
      if (line.world === this.world) this.hud.banner(line.text, 'rare', { key: 'lighter', ms: 8000 });
    }
    // An online run's clock (HOR-7089): what stands the run still, a pause or a loading screen, is timed for the server;
    // the level-up's cards apart, as they don't count toward the pause cap (the owner's decision 8, HOR-7092).
    this.onlineRun?.stop(stepping ? null : this.state === 'travel' || this.state === 'loading' ? 'load' : this.state === 'levelUp' && !skillsOpen ? 'pick' : 'pause');
    // The frame that lets an online run go again is its stop's to its end (the clock's `stop` just counted it), so it
    // plays none of its time (HOR-7901): played too, the run claimed a frame it also played, past what its batch's window
    // stood, and an honest run's stops went uncredited by the frame's few ms where no earlier window's spare covered it.
    const frame = stepping ? frameTicks(this.tickCarry, resumed && this.onlineRun ? 0 : seconds) : { ticks: 0, carry: 0, alpha: 1 };
    this.tickCarry = frame.carry;
    const ticks = DEBUG.speed * frame.ticks;
    const sprites = this.world.layer.children;
    for (let i = 0; i < ticks && this.state === 'playing'; i++) {
      // AUTO SWAP's W and AUTO POTION's belt keys, commands between ticks as a key's are (HOR-6746): on this page
      // alone, never in a replay.
      this.autoSwapTurn();
      this.autoPotionTurn();
      this.interpolation.beforeTick(sprites);
      this.heroBefore = { x: this.world.player.x, y: this.world.player.y };
      // Solo's turn holds one intent, its own hero's (slot 0), in the queue a party's turns would fill (HOR-1656).
      const intent = this.sampleIntent();
      // A press on a portal at an endgame level's end is a command between ticks (HOR-8155, HOR-8286), never a turn's:
      // the run travels or ends, no tick plays.
      if (this.pressExit(intent)) break;
      this.intents.push([intent]);
      const log = this.inputLog;
      // Counted for the act's `diag` (HOR-8849, pageSession.ts): her gear's timings real or null as this tick steps, and
      // whether it's a catch-up tick, past the frame's first. Read alone.
      if (log) noteActTick(log.ticks, timingsIn(this.kit.id), i > 0);
      this.update(TICK);
      // The act's log ended inside that tick with the run still in play (The Smith's fall, craftWon): the frame steps no
      // further (HOR-8850). The run's end checksum is taken once the tick is done (run.ts finish), after this frame's
      // work: the frame's catch-up ticks stepped meanwhile, in no log, put the page's world a tick or two past its last
      // turn, and every replay of such an honest craft win parted from it at the clock. A death, an act's portal or a
      // level's portal already stand the run still (its state), so its frame steps no further either.
      if (log && this.inputLog !== log) break;
    }
    if (ticks) this.interpolation.afterTicks(sprites);
    // The drawing stands between the last two ticks, by how far the frame is into the next (interpolate.ts).
    this.drawAlpha = this.state === 'playing' && stepping ? frame.alpha : 1;
    this.weatherSeconds = this.state === 'camp' ? dt * steps : stepping ? Math.min(seconds, MAX_FRAME) * DEBUG.speed : 0;
    // The camp is walked at the world's pace, ?speed= or not: there's nothing in it to hurry (HOR-1129).
    for (let i = 0; i < steps && this.state === 'camp'; i++) this.updateCamp(dt);
    // Gear dropped from the character screen falls to the floor while it holds the run (HOR-213): only what she dropped,
    // which no rule counts. A monster's drop still tumbling waits for the run. In a lockstep run (an online one) hers
    // waits too (HOR-7090): when it lands decides when she can pick it up again, and the server's replay has no frames.
    if (this.state === 'character' && !this.bank.lockstep) landItems(this.world, dt * steps, true);
    if (this.deathTime !== null) this.deathTime += dt * steps;
    this.frameGuard.run('render', () => this.render());
    // Every so often in play, once the frame is drawn, the hero as she stands into her saved run (HOR-765): a phone that
    // kills the tab resumes at most CHECKPOINT_EVERY seconds back. Written only if it changed.
    if (this.state === 'playing' && this.purse.running && !this.offRecord) attempt('run checkpoint', () => this.runSaver.tick(seconds));
  }

  /**
   * Whether 'playing' has a run under it to play (HOR-2517). The camp in 'playing' (a Book of Skill read from the
   * mercenary's panel there went back to 'playing') ran the run's frame with no Director: it threw every frame and the
   * camp stood frozen. Over the camp, the camp takes its frames back; with no Director yet, the frame waits. Each is
   * noted for REPORT (the wait once).
   */
  private strayPlay(): boolean {
    if (!this.camp && this.director) {
      this.strayNoted = false;
      return true;
    }
    if (this.camp) {
      diagnostics.note('error', "state: 'playing' over the camp, back to the camp");
      this.state = 'camp';
    } else if (!this.strayNoted) diagnostics.note('error', "state: 'playing' with no run's director, held");
    this.strayNoted = !this.camp;
    return false;
  }

  /** Whether a run is up (in play or held by its screens), not the menus, town, the camp or the way between acts. */
  private get inRun() {
    return !!this.world && !this.camp && this.state !== 'select' && this.state !== 'town' && this.state !== 'travel' && this.state !== 'loading';
  }

  /** Whether the last run-active state sent to the Android shell; null before the first. */
  private runActiveSent: boolean | null = null;

  /** Tells the Android shell whether a run is being played (its background service runs only for an active run). */
  private syncRunActive() {
    const active = this.inRun && this.state === 'playing';
    if (active === this.runActiveSent) return;
    this.runActiveSent = active;
    (globalThis as { __d2sAndroid?: { setRunActive?: (active: boolean) => void } }).__d2sAndroid?.setRunActive?.(this.inRun && this.state === 'playing');
  }

  /**
   * Whether a change of the save here is the run's own, which its batches carry, rather than the camp's save action: in
   * a run, and online only while its run is open (HOR-7706). On the screens after an online run's end (the character
   * screen from Charsi's window after a death or a tier's clear) and in the Training Ground the run's world still stands,
   * but no batch goes: written as the run's, the copy held a change the server never got (a Codex read, a quest item, the
   * weapon sets swapped, a Skill Modifier option), undone by the next reload.
   */
  private get runOwns() {
    return this.inRun && (!onlineHere() || !!this.onlineRun);
  }

  private layout() {
    const { width, height } = this.app.screen;
    // A portrait screen turns D2's frame on its side: the nearest edge stays 300 units from the hero, as the top and
    // bottom of a desktop screen are, so monsters give the same warning. Where they come in is the field's, the same on
    // every screen (reach.ts, HOR-3421).
    this.scale = viewScale(width, height);
    setWorldTextScale(this.scale);
    const screen = (this.world.screen ??= { halfW: 0, halfH: 0 });
    screen.halfW = width / this.scale / 2;
    screen.halfH = height / this.scale / 2;
  }

  /** What the screen shows round the camera (World.screen, HOR-1650), for the drawing; the run's view before any. */
  private screenView() {
    return this.world.screen ?? this.world.view;
  }

  /**
   * What the screen shows now, as the run's view (HOR-1650, World.view): what the simulation lays its field round (the
   * spawn ring, the monsters left behind, the scenery and wells, the border, the portal, the smith and the Cairn Stones
   * in sight). The screen's half-sizes (D2's 800×600 at least, renderScale.ts viewScale), so a run follows her screen as
   * on main, turned or resized mid-act; or ?view=WxH, half-sizes in world units (a harness's). The simulation never
   * reads it: a run starts on it (startView) and a change reaches World.view as an input, in the tick's turn
   * (sampleIntent), so a replay of the turns lays the same field whatever its own screen.
   */
  private runView(): { halfW: number; halfH: number } {
    if (DEBUG.view) return { ...DEBUG.view };
    const { width, height } = this.app.screen;
    const scale = viewScale(width, height);
    return { halfW: width / scale / 2, halfH: height / scale / 2 };
  }

  /**
   * Where the hero walks this frame. Keys win; otherwise D2's mouse: a click walks to that spot, and holding the left
   * button keeps walking toward the cursor.
   */
  /**
   * Turns the field's hue by `hue` degrees (the Cow tier's trip, cowTier.ts), or back with 0. A filter on the field
   * alone, not a CSS one on the page: the floor's names and the HUD keep their colours (HOR-968). One that reads no
   * alpha (fieldHue.ts, HOR-8153), so the world keeps its merged batches under it (worldBatch.ts): Pixi's
   * ColorMatrixFilter had the layer draw nine times the batches all through the tier.
   */
  private paintHue(hue: number) {
    if (!hue) {
      this.scene.filters = [];
      return;
    }
    this.hueFilter ??= new FieldHue();
    this.hueFilter.turn(hue);
    this.scene.filters = [this.hueFilter];
  }

  /** A frame of her steering to the watch, and its line to the log when steering went wrong (HOR-4307). */
  private watchSteering(frame: SteerFrame) {
    const line = this.steerWatch.step(frame, () => `${this.input.describe()}, ${inputMode()} mode`);
    if (line) diagnostics.note('note', line);
  }

  /** A few plain numbers beside a log's checksums (inputLog.ts Seen): what a replay's report names when two worlds part. */
  private seen(): Seen {
    const { world } = this;
    const p = world.player;
    return { kills: world.kills, level: p.level, xp: this.xp, gold: world.gold, life: p.life, x: p.x, y: p.y, enemies: world.enemies.length, pickups: world.pickups.length, missiles: world.projectiles.length + world.hostiles.length };
  }

  /**
   * The act's input log begins (inputLog.ts, HOR-7086), as enterAct opens it: from the save as the run started, the run's
   * and the act's seeds, its view and field. Every act of a run started fresh or by CONTINUE is logged; one a portal led
   * into carries the run's acts before it (finishInputLog), which a replay plays through to bring its start about.
   */
  private beginActLog() {
    this.finishInputLog();
    const world = this.world;
    // A fresh run or a CONTINUE begins from the save alone; a kept hero's start, a tier's or past Baal from a hero the
    // log's header doesn't hold yet (phase 5's run ticket).
    const online = this.onlineRun;
    // Online, every act is logged (HOR-7089): a kept hero's start or a tier's as a run's, its kind in the header's online.
    const kind = this.runStartMode === 'fresh' ? 'run' : this.runStartMode === 'resume' ? 'continue' : online ? 'run' : null;
    // A CONTINUE's run begins in the act its portal takes it into (resume.ts restoreRun), not the new run's Act I its reset
    // lays first.
    if (kind === 'continue' && this.state !== 'travel') return;
    if (!(this.recordInput || online) || !this.runStartSave || !kind) return;
    void dataHash().then((hash) => (this.dataHashed = hash), () => {});
    const recorder = new ActRecorder({
      version: LOG_VERSION,
      build: BUILD_ID,
      data: this.dataHashed,
      runSeed: world.random.seed,
      act: world.act,
      stream: this.actStream(),
      seed: world.random.state,
      start: { kind, query: location.search, save: this.runStartSave, key: saveKeys().save, autoStats: autoStats(), ...(!endPull() && { endPull: false as const }), ...(!openChests() && { openChests: false as const }), cls: this.kit.id, ...(!this.walkUpTrade && { trade: false as const }) },
      view: { halfW: world.view.halfW, halfH: world.view.halfH },
      field: this.bank.field,
      lockstep: this.bank.lockstep,
      ...(online && { online: { run: online.ticket.run, kind: online.ticket.kind, actSeed: this.onlineActSeed ?? 0, tier: online.ticket.tier, ...(online.ticket.kind === 'terror' && this.onlineOffer !== null && { offer: this.onlineOffer, rows: true as const }) } }),
    });
    this.inputLog = recorder;
    noteActBegan();
    // An online run's batches carry the act's turns as they're written, and its header without the save the server
    // kept as the run started.
    if (online) {
      recorder.onTurn = (intent, commands) => online.turn(intent, commands);
      // The page's engine family beside it (HOR-8091, platform.ts), the owner's to count refusals by, and a phone's marks
      // its account as another app's copy (HOR-9404): never the user
      // agent, never shown to players, and no replay reads it. And the page's session (HOR-8849, pageSession.ts): how long
      // it has been open, the runs begun on it, the saves sync loaded again and the times it hid, the same way.
      online.actHeader({ ...recorder.header, start: { ...recorder.header.start, save: undefined }, platform: pagePlatform(), session: pageSession() });
    }
  }

  /** The act's input log ends (HOR-7086): its last checksum, kept on inputLogs and handed to onInputLog. */
  finishInputLog(): ActLog | null {
    const log = this.inputLog;
    if (!log) return null;
    this.inputLog = null;
    const world = this.world;
    const done = log.finish(() => this.worldSum(world), () => this.seen());
    done.header.data ||= this.dataHashed;
    // To the run whose log it is (HOR-7676): a log the server's end of its run left open is ended by the next run's
    // start (reset), and its tail isn't that run's.
    if (done.header.online) this.onlineRun?.actTail(done.tail, done.header.online.run);
    // The run's acts before it (ActLog.prior), which its replay plays through first; this one joins them.
    done.prior = this.runLogs.map(({ turns, boundaries, tail }) => ({ turns, boundaries, tail }));
    this.runLogs.push(done);
    this.inputLogs.push(done);
    if (this.inputLogs.length > 16) this.inputLogs.shift();
    this.onInputLog?.(done);
    return done;
  }

  /** Items as commands name them (commands.ts): by run id in the run, else by the save's id. */
  private itemIndex(): ItemIndex {
    const world = this.world;
    return {
      refOf: (item) => {
        const run = world && runIdOf(world, item);
        return run !== undefined ? { $r: run } : item.id ? { $s: item.id } : null;
      },
      find: (ref: ItemRef) => {
        // The essences' count too (HOR-9065): Larzuk's Essence is lifted off it by its stack (`liftEssence`).
        const all = [...saveItems(this.save), ...essenceStacks(this.save), ...(this.save.cursor ? [this.save.cursor.item] : []), ...(world?.pickups.flatMap((p) => (p.item && !p.dead ? [p.item] : [])) ?? [])];
        return '$r' in ref ? (all.find((item) => runIdOf(world, item) === ref.$r) ?? null) : (all.find((item) => item.id === ref.$s) ?? null);
      },
    };
  }

  /**
   * A screen's buttons as the HUD gets them (HOR-7086): each that changes what plays (commands.ts SCREEN_CALLS) goes
   * through the command door, the rest as they were. The plain ones are kept for a replay to press.
   */
  private logged<T extends object>(screen: ScreenName, actions: T): T {
    // A screen shown before this run began (HOR-8710: the camp's, left open into a CONTINUE) is no screen of the run's:
    // its presses go unlogged, as its replay never shows it.
    const run = this.runId;
    const plain = actions as Record<string, unknown>;
    if (screen === 'levelUp' || screen === 'boons') this.screenGuard.open(screen, 1);
    const kept: Record<string, (...args: any[]) => unknown> = {};
    const out: Record<string, unknown> = { ...plain };
    for (const call of SCREEN_CALLS[screen] as readonly string[]) {
      const fn = plain[call];
      if (typeof fn !== 'function') continue;
      kept[call] = fn as (...args: any[]) => unknown;
      out[call] = (...args: unknown[]) => {
        if (run === this.runId) this.logCommand({ screen, call }, args);
        return this.through(() => (fn as (...a: unknown[]) => unknown)(...args));
      };
    }
    (this.screenActs ??= new Map()).set(screen, kept);
    return out as T;
  }

  /** The HUD's character screen, its hands on gear through the command door (HOR-7086). */
  private showCharacter(...[view, actions, merc]: Parameters<Hud['showCharacter']>) {
    // His paper doll's hands too (HOR-7676), apart from hers: a weapon put on him or taken off him mid-run is the run's.
    return this.hud.showCharacter(view, this.logged('gear', actions), merc?.doll.actions ? { ...merc, doll: { ...merc.doll, actions: this.logged('mercGear', merc.doll.actions) } } : merc);
  }

  /** The HUD's level-up cards, through the command door (HOR-7086). */
  private showLevelUp(...[views, counts, actions, status]: Parameters<Hud['showLevelUp']>) {
    return this.hud.showLevelUp(views, counts, this.logged('levelUp', actions), status);
  }

  /**
   * The HUD's trade window, its wares, Buy Back page, Resurrect line, gamble and hands on gear through the command door
   * (HOR-7086). Each page a level down in its actions has a screen of its own: the door reads a screen's top level alone,
   * and the Buy Back page's went unlogged till HOR-7877 (an item bought back mid-run, never in its replay).
   */
  private showTradeWindow(...[gold, wares, actions, gear]: Parameters<Hud['showTown']>) {
    const town = this.logged('town', actions);
    town.sold = this.logged('sold', actions.sold);
    if (actions.resurrect) town.resurrect = this.logged('resurrect', actions.resurrect);
    return this.hud.showTown(gold, wares, town, gear && { ...gear, actions: this.logged('gear', gear.actions), ...(gear.gamble && { gamble: this.logged('gamble', gear.gamble) }) });
  }

  /** Whether an option is being set from the log's own entry (optionSet). */
  private optionSetting = false;

  /**
   * An option the log keeps (`autoStatsOn`, `endPullOn`) set as its entry says (HOR-8242). The page logs each change
   * through the option's watcher, never the command door, so a replay setting it set the watcher off again, and that log
   * went on the list of what the press did in its own course (replayCommand's passOver, HOR-7724): the log's next press
   * of the option at the same moment was passed over as if it were that. Turned on and off in one tick, AUTO STATS stayed
   * on in the replay, which put a level-up's points on Strength that the page had banked.
   */
  private optionSet<T>(set: () => T): T {
    this.optionSetting = true;
    try {
      return set();
    } finally {
      this.optionSetting = false;
    }
  }

  /** A command into the act's log, while one records (HOR-7086). */
  private logCommand(c: { screen: ScreenName; call: string } | { game: GameCall }, args: readonly unknown[]): boolean {
    // An option set from the log's own entry (optionSet): its watcher's log of it is that entry, never one more.
    if (this.optionSetting) return false;
    const log = this.inputLog;
    // In a run, and in a smith's window mid-run too (HOR-7090): its state is 'town', which inRun leaves out, and a log
    // without its buys, gambles and leave had the replay stand in her window for ever, the run refused.
    if (!log || !(this.inRun || (this.state === 'town' && !!this.world && !this.camp))) return false;
    // A command a replayed one does in its own course (HOR-7724): the recording logged it there, so the replay passes
    // over the log's entry for it (`replayCommand`).
    if (this.loggedInReplay) {
      this.loggedInReplay.push(c);
      return true;
    }
    // The world as it stands before the first command since the last tick (HOR-8096): what the online run's batches of
    // the turns played say, as the command waits for the next tick's turn.
    this.onlineRun?.commanded?.();
    // A command the log can't hold (an item it can't name) ends the log, never the action: the act goes unproven.
    try {
      log.command({ ...c, args: encodeArgs(args, this.itemIndex()) } as Command);
      return true;
    } catch (error) {
      noteError('input log', error);
      this.inputLog = null;
      return false;
    }
  }

  /**
   * A roll's wait over on this page (HOR-8421, the sync's `settled`): marked in the act's log where it ended, before what
   * follows from it, so the run's replay takes nothing while it waits either. Where no act's log records (between two
   * acts, the portal stepped into with a seed still out; a loading screen), the run carries it into its next turn or its
   * end's tail, as the clock's stops (run.ts mark): dropped, the replay kept the roll waiting into the next act and
   * refused every press there. Outside a run, nothing.
   */
  seedSettled() {
    if (this.logCommand({ game: 'seed' }, [])) return;
    this.onlineRun?.mark?.({ game: 'seed', args: [] });
  }

  /**
   * The command door for the game's own calls (commands.ts GameCall, HOR-7086): logged, then done. What a key, a HUD
   * button or the harness's driver does in a run comes through here.
   */
  command(call: GameCall, ...args: unknown[]): unknown {
    // A press that does nothing where the page stands is never logged (HOR-8144): its replay, standing elsewhere, would
    // act on it.
    if (!(this.state === 'paused' && HELD_BY_PAUSE.has(call))) this.logCommand({ game: call }, args);
    return this.through(() => this.gameCall(call, args));
  }

  /** How deep the page is in the game's own doors (`through`); 0 outside them. */
  private doors = 0;

  /**
   * `fn` through one of the game's own doors (HOR-9108): a logged screen press (`logged`), a game command (`command`),
   * the frame (the ticker's `tick`), a roll's answer (`act`'s `again`) or the sync's hooks (onlineHooks). A save action
   * an online run takes outside every one is counted for the act's `diag` (pageSession.ts noteUnpressed): what took
   * picks and gear changes no log held (HOR-9034) says where it came from.
   */
  private through<T>(fn: () => T): T {
    this.doors++;
    try {
      return fn();
    } finally {
      this.doors--;
    }
  }

  private gameCall(call: GameCall, args: unknown[]): unknown {
    const [a, b] = args as [any, any];
    switch (call) {
      case 'character':
        return this.openCharacter(a, b);
      case 'merc':
        return this.toggleMerc();
      case 'interact':
        return this.padInteract();
      case 'drink':
        return this.drinkFrom(a);
      case 'swap':
        return this.swapWeaponSet(a === true);
      case 'rest':
        return this.toggleRest(a);
      case 'gearRest':
        return this.toggleGearRest(a);
      case 'spend':
        return this.spendStatPoints(a, b);
      case 'autoStats':
        return this.build?.unspent ? this.autoPlace(() => autoAssign(this.build, this.world.player, a?.length ? a : undefined)) : 0;
      case 'walk':
        this.walkTarget = a;
        return;
      case 'tome':
        return this.readTome(a);
      case 'tree':
        return this.treePick?.(a);
      case 'mod':
        // In the camp a save action (HOR-7599, saveActions.ts setSkillMod); in a run the run's, its batches carry it.
        if (this.runOwns) {
          if (!setSkillMod(this.save, this.kit.id, a, b)) return;
          writeSave(this.save);
        } else if (!this.act({ kind: 'setSkillMod', cls: this.kit.id, skill: a, option: b ?? null }).ok) return;
        if (this.world) this.world.player.skillMods = skillModsOf(this.save, this.kit.id);
        return;
      // The log's own entry, which the option's watcher wrote on the page: set here, the watcher stays quiet (HOR-8242).
      case 'autoStatsOn':
        return this.optionSet(() => setAutoStats(!!a));
      case 'endPullOn':
        return this.optionSet(() => setEndPull(!!a));
      case 'openChestsOn':
        return this.optionSet(() => setOpenChests(!!a));
      case 'lootFilter':
      case 'lootRules':
      case 'lootTwin': {
        // The LOOT FILTER (HOR-1641) as a save action, then the floor looked at again (HOR-7689: logged in a run). Its
        // lines alone, or one card's KEEP or SELL, over the filter as it stands (HOR-9443, lootFilter.ts lootCommanded).
        const filter = lootCommanded(this.save.lootFilter ?? {}, call, args);
        if (!filter) return;
        this.act({ kind: 'lootFilter', filter });
        return this.refilter();
      }
      case 'leave':
        return this.leftBeforePortal();
      // Baal's screen's ways on (HOR-7488): only while it stands, as a replay presses them where the log says.
      case 'afterBaal':
        if (!this.afterBaal) return;
        if (a === 'onward') return this.continueRunTo();
        if (a === 'town') return this.visitAfterBaal();
        if (a === 'end') return this.endAfterBaal();
        return;
      // A portal at an endgame level's end (HOR-8286); `siegeDoor` is The Siege's name for it before (HOR-8155), which a
      // log of its runs may hold.
      case 'exitPortal':
      case 'siegeDoor':
        return this.takeExit(a);
      case 'portal': {
        const entry = this.clearing?.portal?.entry;
        if (entry) entry.called = !!a;
        return;
      }
      // An online run's clock stood here (HOR-7466, online/run.ts stop): a mark for the server, nothing for the world.
      case 'stop':
        return;
      // A roll's wait ended here on the page (HOR-8421, the sync's `settled`): a replay settles its own roll here.
      case 'seed':
        if (this.replaySeeds && this.replaySeedMarks) this.replaySeedIn();
        return;
    }
  }

  /**
   * SAVE AND EXIT before a fallen boss's portal (leaveRun, the `leave` command): what his portal would have done. Left
   * before the last boss's (HOR-965): the floor's gold and chests taken and the hero kept as she stands; the win itself
   * was the save's as he fell. Left past an act boss (HOR-1340): his portal's sweep, the floor's gems, gold and chests the
   * run's, into the next act's start it's saved at (runSave.ts actWon).
   */
  private leftBeforePortal() {
    if (this.won) this.takeLastPortal(this.won);
    else if (this.clearing && this.runSaver.bossDown) {
      attempt('save and exit: the floor', () => this.sweepFloor());
      this.checkpointRun();
    }
  }

  /** The commands a replayed command did in its own course, logged then just after it (`replayCommand`). */
  private loggedInReplay: ({ screen: ScreenName; call: string } | { game: GameCall })[] | null = null;
  /** Those the last replayed command did, and the world's time it did them at: the log's next entries, passed over. */
  private passOver: { at: number; commands: ({ screen: ScreenName; call: string } | { game: GameCall })[] } = { at: -1, commands: [] };

  /**
   * A logged command done again (tools/harness/headless/replay.ts, tools/replay/play.ts): its items found by their
   * references. A command that does another in its own course (`merc` over the character screen shuts it through its
   * close button, hud.ts closeCharacter: `gear close`) logged both, the second just after the first, and the second is
   * done again by the first here too, so the log's entry for it is passed over (HOR-7724): done twice, the second close
   * shut the hireling's panel the first had opened, and an honest run was refused.
   */
  replayCommand(c: Command): unknown {
    const time = this.world?.time ?? -1;
    const next = this.passOver.commands[0];
    if (next && this.passOver.at === time && ('game' in next ? 'game' in c && c.game === next.game : !('game' in c) && c.screen === next.screen && c.call === next.call)) {
      this.passOver.commands.shift();
      return undefined;
    }
    this.passOver = { at: time, commands: [] };
    // A press on an item the run no longer has did nothing on the page (HOR-8079): the screen still drew it (a Codex
    // read, pressed again before the screen redrew), and its door logged the press before anything was done. Done here,
    // it threw at the missing item and refused the honest run; nothing done, the checksum judges what follows.
    const index = this.itemIndex();
    if (namesGone(c.args, index)) return undefined;
    const args = decodeArgs(c.args, index);
    const done: ({ screen: ScreenName; call: string } | { game: GameCall })[] = [];
    this.loggedInReplay = done;
    try {
      if ('game' in c) return this.gameCall(c.game, args);
      const fn = this.screenActs?.get(c.screen)?.[c.call];
      // A way out of a screen this replay never showed (HOR-8710: one opened in the camp, its close logged in the run)
      // does nothing, as on the page it shut nothing of the run's; any other press on it is the log's fault.
      if (!fn && SCREEN_EXITS[c.screen] === c.call) return undefined;
      if (!fn) throw new Error(`no ${c.screen} screen to press ${c.call} on`);
      if (c.screen === 'levelUp' || c.screen === 'boons') {
        const openNow = this.state === 'levelUp' && (c.screen === 'boons' ? this.boonsOpen : !this.boonsOpen);
        if (!openNow) this.screenGuard.close();
        const allowed = this.screenGuard.consume(c.screen);
        if (!allowed.ok) {
          this.noteReplayFault(allowed.fault);
          return undefined;
        }
      }
      return fn(...args);
    } finally {
      this.loggedInReplay = null;
      this.passOver = { at: this.world?.time ?? -1, commands: done };
    }
  }

  /**
   * The gold she carries (RunGold.carried): the bank, and in a run the gold it found that isn't in the bank yet. A
   * replay counts a run's gold by it (tools/replay/play.ts, HOR-7090): the run's gold goes into the bank at moments no
   * log holds (SAVE AND EXIT, the page hidden), and the two together never move as it does.
   */
  carriedGold(): number {
    return this.purse.carried(this.save, this.world);
  }

  /**
   * Her experience as a bank of hers would hold it now (HOR-7881), where one comes at a moment no log holds: past the
   * last boss's fall a hidden page keeps her as she stands (bankHidden, win.ts winAtPortal), and its batch claims that
   * bank. Null where no bank would take her as she stands: before his fall (a hidden page keeps her saved run at its
   * act's start), out of a run or once it has ended, the training ground, a run that counts for nothing (a ?terror=
   * tier), and a retired copy playing out her run (her bank is the copy's, not the hero's the batches read). A replay
   * counts a run's experience by it beside her bank (tools/replay/play.ts ExperienceCount), as its gold by carriedGold.
   */
  bankableXp(): number | null {
    if (!this.won || !this.purse.running || this.training || this.whose !== 'hero') return null;
    return this.winRun().counts ? this.xp : null;
  }

  /** The world's checksum, all its sections in one (checksum.ts, HOR-1655): the harness's per-minute record has it. */
  worldChecksum(): number {
    return this.worldSum().all;
  }

  /**
   * The world's checksum by section, with what it reads beside the world (checksum.ts SumBeside, HOR-7090): the hero's
   * growth and build, and her summons. The one way the game, its log, an online run's batches and the replay take it.
   */
  worldSum(world: World = this.world): Checksum {
    return checksum(world, this.sumBeside(world));
  }

  /** What the checksum reads beside `world` (checksum.ts SumBeside): her growth and build, and her summons. */
  private sumBeside(world: World): SumBeside {
    const hero = this.heroSlot;
    return {
      ...(hero && { growth: { xp: hero.xp, level: hero.level, pendingLevelUps: hero.pendingLevelUps, pendingChests: hero.pendingChests }, build: hero.build }),
      allies: [...minionsOf(world, undefined, true), ...bodiesOf(world)],
    };
  }

  /**
   * The world's checksum by part, a few plain numbers and the finer ones inside the parts (HOR-8019, fineCheck.ts), as an
   * online batch says them beside its `sum` (HOR-8070, online/src/batchCheck.ts) and its replay sets against them where
   * it parts (tools/replay/play.ts): what parted, named. Read alone, as the checksum is: it makes no state. With its
   * sub-hashes (HOR-8019, subCheck.ts): each field of the hero and the build, and with `end` (the run's end batch) the
   * systems, the floor by kind, the side and the act, so a part that parted with every number the same names its field.
   * And the floor at every batch (HOR-8849, fineCheck.ts floorCheck): its kinds and the items on it, by run id and name.
   */
  batchCheck(world: World = this.world, end = false): BatchCheck {
    const hero = this.heroSlot;
    const p = world.player;
    const allies = [...minionsOf(world, undefined, true), ...bodiesOf(world)];
    return {
      parts: partsOf(this.worldSum(world)),
      seen: {
        time: world.time,
        rng: world.random?.state ?? 0,
        kills: world.kills,
        gold: world.gold,
        xp: Math.floor(hero ? hero.xp : this.xp),
        level: hero ? hero.level : p.level,
        life: p.life,
        x: p.x,
        y: p.y,
        monsters: world.enemies.length,
        allies: allies.length,
        pickups: world.pickups.length,
        missiles: world.projectiles.length + world.hostiles.length,
      },
      fine: fineNumbers(world, allies),
      sub: subHashes(world, { ...this.sumBeside(world), allies }, end),
      // The floor by kind and its items by run id and name (HOR-8849): a floor that parted names its item.
      floor: floorCheck(world),
    };
  }

  /**
   * This machine's player's intent for the next tick (HOR-1656, intent.ts): the keys', the stick's or the pad's
   * direction, and a click or a held button as a world point through this screen's camera.
   */
  private sampleIntent(): Intent {
    const move = this.input.moveVector();
    // The screen's view, when it changed since the last turn said (a phone turned, a window resized or full screen).
    const now = this.runView();
    const sent = this.sentView;
    const view = !sent || sent.halfW !== now.halfW || sent.halfH !== now.halfH ? (this.sentView = now) : null;
    const { pointer } = this.input;
    // SHOW ITEMS held (smith.ts lootingHeld), which the walk up to a smith reads (HOR-7086).
    const loot = lootingHeld(this.input) ? (true as const) : undefined;
    // In the whole units an input log keeps (inputLog.ts, HOR-7086), recorded or not: the run plays what a replay reads.
    if (!pointer.down && !pointer.pressed) return quantizeIntent({ move, ...(loot && { loot }), ...(view && { view }) });
    const at = worldPoint(pointer.x, pointer.y, this.layer.position, this.scale);
    const intent: Intent = { move, ...(pointer.pressed && { press: at }), ...(pointer.pressed && TOUCH && { touch: true as const }), ...(pointer.down && { hold: at }), ...(loot && { loot }), ...(view && { view }) };
    pointer.pressed = false;
    return quantizeIntent(intent);
  }

  /** A new run's view (World.view): the screen's as it starts, which the turns go on from (sampleIntent). */
  private startView() {
    const view = this.runView();
    this.sentView = { ...view };
    return view;
  }

  /**
   * What a press at `at` lands on (Intent.hit, HOR-7757), in the order a press takes them: gear or a chest on the floor
   * (its name or its look), else an unused shrine (its art or its name), else Cain's gibbet, else a red portal. Each is
   * hit-tested against what's drawn: gear's name is laid out in the page's fonts and a portal's size is its art's, which
   * a replay's page has otherwise, so the turn carries what the player's press found, and its replay goes there. Played
   * before the turn is logged (update), on the world as steer then reads it.
   */
  private pressHit(at: Point, touch: boolean): PressHit {
    const world = this.world;
    const item = floorItemAt(world, at.x, at.y, touch);
    const portal = this.redPortals().findIndex((p) => p.under(at.x, at.y, touch));
    // Gear HIDE AND SELL leaves undrawn (HOR-6683) never takes a press on a red portal's gate (HOR-8967): it has no look
    // or name there to click, and it took every press on the gate.
    if (item && !(undrawn(item) && portal >= 0)) return { item: world.pickups.indexOf(item) };
    const shrine = this.scenery.shrines.indexAt(at.x, at.y);
    if (shrine >= 0) return { shrine };
    if (this.search?.goalAt(at.x, at.y)) return { gibbet: true };
    return portal >= 0 ? { portal } : { none: true };
  }

  private steer(player: Player, intent: Intent) {
    const keys = intent.move;
    // By hand, for the steering watch (HOR-4307); a click's walk goes round walls, so it's none of its business.
    this.steeredBy = keys.x || keys.y ? this.input.steeredBy : null;
    if (keys.x || keys.y) {
      this.walkTarget = null;
      this.world.reaching = null;
      this.shrineGoal = null;
      this.searchGoal = null;
      this.campGoal = null;
      this.callPortal(null);
      // Steered off: a call on the smith is dropped, so SHOW ITEMS held stops her window again (HOR-5758).
      this.clearing?.walkUp?.drop();
      this.clearing?.chestWalkUp?.drop();
      this.trainer?.walkUp.drop();
      return keys;
    }
    const at = intent.press ?? intent.hold;
    if (at) {
      if (intent.press) {
        // One on gear on the floor, its name or its look, walks to it and picks it up, as D2's click does (HOR-998); one
        // on a chest walks onto it and opens it (HOR-1070).
        // A finger's reach is the press's own (Intent.touch), not this machine's, so a replay finds the same (HOR-7086).
        // What it landed on is the turn's (Intent.hit, HOR-7757), as the player's screen hit-tested it.
        const hit = intent.hit ?? this.pressHit(at, !!intent.touch);
        const found = 'item' in hit ? this.world.pickups[hit.item] : undefined;
        // Never one the LOOT FILTER hides (HOR-9428), which no click takes: a logged hit naming one is a walk there.
        const item = found && !found.dead && found.loot !== 'hide' ? found : null;
        // A click or tap on the act's smith calls on her (HOR-489): walking up opens her window, as D2's NPCs talk. Not
        // one on loot lying over her: that's for the loot (HOR-5758).
        this.clickSmith(at.x, at.y, !!item);
        // In the camp, one on Charsi or the waypoint (HOR-1129).
        this.clickCamp(at.x, at.y);
        const talkTo = this.camp?.talkTo;
        const spot = talkTo ? this.camp?.view.spots().find((s) => s.id === talkTo) : undefined;
        this.campGoal = spot ? { x: spot.x, y: spot.y } : null;
        // One on the Siege's stash chest walks to its feet (HOR-8700), as the camp's chest's: its lid is past its reach.
        const chest = this.clearing?.chest;
        if (chest && !item && onChest(at.x - chest.x, at.y - chest.y)) this.campGoal = { x: chest.x, y: chest.y };
        this.world.reaching = item;
        // One on a shrine, its standing stone or its name, walks to its feet, where walking into it uses it (HOR-1400).
        this.shrineGoal = 'shrine' in hit ? this.scenery.shrines.spotOf(hit.shrine) : null;
        // One on Cain's gibbet walks to its feet, where walking into it drops it open (HOR-1634).
        this.searchGoal = 'gibbet' in hit ? (this.search?.gibbetSpot ?? null) : null;
        // One on a red portal walks to its foot and goes through (HOR-3782): a step into one alone no longer does. Loot
        // on the floor in front of it comes first, so a click meant for the loot isn't the way on.
        const gate = 'portal' in hit ? (this.redPortals()[hit.portal] ?? null) : null;
        this.callPortal(gate);
      }
      // Held down after a click on gear or a shrine, she keeps on to it rather than to the cursor.
      const reaching = this.world.reaching;
      const shrine = this.shrineGoal && this.scenery.shrines.standingAt(this.shrineGoal.x, this.shrineGoal.y) ? this.shrineGoal : null;
      this.walkTarget =
        reaching && !reaching.dead
          ? { x: reaching.x, y: reaching.y }
          : shrine
            ? { ...shrine }
            : this.searchGoal
              ? { ...this.searchGoal }
              : this.portalGoal
                ? { ...this.portalGoal }
                : this.campGoal
                  ? { ...this.campGoal }
                  : at;
    }
    // On to where what she was sent for lies now: scenery laid on her way can move it clear (HOR-1070).
    const reaching = this.world.reaching;
    if (this.walkTarget && reaching && !reaching.dead) this.walkTarget = { x: reaching.x, y: reaching.y };
    const target = this.walkTarget;
    if (!target) return keys;
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const d = SimMath.hypot(dx, dy);
    if (d < ARRIVE_DISTANCE) {
      this.walkTarget = null;
      return { x: 0, y: 0 };
    }
    // In Tristram's map (HOR-2032) and the camp (HOR-2385) a click walks her round its walls, as D2's click paths.
    const walls = this.camp ? this.campWalls(this.camp) : this.world.walls;
    return walls ? walls.route(player, target, this.world.time) : { x: dx / d, y: dy / d };
  }

  /**
   * Whether the run holds still before its act's first tick (update; a replay waits on it too, tools/replay/play.ts): the
   * act's first monsters still loading (stage.ts ready), or, in a lockstep run, the hero's class gear (HOR-8381, gear.ts
   * holdsPlay), whose numbers time her flinch, block, kick and modes there: a page that played on its look's numbers
   * meanwhile parted from its replay, which has the manifest.
   */
  actHeld(): boolean {
    return !this.director.ready(this.world) || holdsPlay(this.bank.lockstep, this.world.player.cls);
  }

  private update(dt: number) {
    const world = this.world;
    // The tick's intent for her slot (HOR-1656): the turn tick() queued from this machine's input, or one sampled now when the
    // harness steps update() itself. Taken before the loading hold, so a press while the act loads walks no one.
    const intent = this.intents.shift()?.[OWN_SLOT] ?? this.sampleIntent();
    // The act's first monsters are still loading, or the hero's gear timings (HOR-8381): hold the run still until they're
    // in, behind the act's title card (or a plain notice without D2's fonts). The hold steps nothing and is in no log
    // (HOR-7086): a view its turns said waits for the first tick that steps.
    if (this.actHeld()) {
      if (intent.view) this.heldView = intent.view;
      if (!this.loadingShown) {
        // The act's card and music now, behind its loading; its hero's line, a timer of the world's, waits for the first
        // tick that steps to handle the act's event, as on a device whose act was in at once and in the run's replay
        // (HOR-7090). Scheduled here, before the run's first tick, it was one more timer in the world's checksum than
        // the replay's: a batch sent while the act loaded was refused at its tick 0, and the line came a tick early.
        for (const event of world.events) {
          if (event.type !== 'act' || event.shown) continue;
          this.introduceAct(event.index, event.farm, false, false);
          event.shown = true;
        }
        if (!this.actCard) this.hud.banner('Loading…', 'normal');
      }
      this.loadingShown = true;
      return;
    }
    let turn = this.heldView && !intent.view ? { ...intent, view: this.heldView } : intent;
    this.heldView = null;
    if (this.replayMode) {
      if (isIllegalMoveVector(turn.move)) this.noteReplayFault('illegal_move');
    } else {
      const clamped = clampMoveVector(turn.move);
      if (clamped.x !== turn.move.x || clamped.y !== turn.move.y) turn = { ...turn, move: clamped };
    }
    // What a press lands on, hit-tested here against what this page draws (pressHit, HOR-7757): in the turn the log and
    // the run's batches carry, so its replay goes where the player's press went. A replay's turn has it from the log.
    if (turn.press && !turn.hit && this.state === 'playing') turn = { ...turn, hit: this.pressHit(turn.press, !!turn.touch) };
    // A new view, as the turn says the screen became (HOR-1650): the field goes round it from this tick on.
    if (turn.view) Object.assign(world.view, turn.view);
    // The act's input log (HOR-7086): the turn, and the world's checksum at its start and each batch's end.
    const log = this.inputLog;
    // The act's opening steps (HOR-9268, run.ts stepSums): the world's checksum by part at its start, before its first
    // tick, and after every STEP_EVERY-th tick to STEP_UPTO, so the box's replay names the first part and step where its
    // world parted from the page's. Read alone, as the log's own are; a replay's stand-in before it has none to call.
    if (log?.ticks === 0) this.onlineRun?.stepSums?.(0, () => partsOf(this.worldSum(world)));
    log?.turn(turn, () => this.worldSum(world), () => this.seen());
    this.turnNow = turn;
    this.stepWorld(dt, turn);
    if (log && log === this.inputLog) log.stepped(() => this.worldSum(world), () => this.seen());
    // The world's checksum after every TRAIL_EVERY-th tick of the act, for the online run's batches (HOR-8849's trail,
    // run.ts trailed): the box's replay names where its world parted from the page's. Read alone, as the log's own are.
    if (log && log === this.inputLog && log.ticks % TRAIL_EVERY === 0) this.onlineRun?.trailed?.(() => this.worldSum(world).all);
    if (log && log === this.inputLog && log.ticks <= STEP_UPTO && log.ticks % STEP_EVERY === 0) this.onlineRun?.stepSums?.(log.ticks, () => partsOf(this.worldSum(world)));
  }

  /** One tick of the run in play (update), on its turn's intent. */
  private stepWorld(dt: number, intent: Intent) {
    const world = this.world;
    const { player } = world;
    this.loadingShown = false;
    if (opening.held) {
      // The run's opening monsters are in: what it started without comes now (deferred.ts).
      opening.release();
      performance.mark('d2s:play');
    }
    // Damage by source (HOR-2583) from the run's first frame in play, a resumed one's or a waypoint's too: its DPS over
    // the run is by the time played, not from the first hit.
    world.meter ??= newMeter(world.time);
    world.time += dt;
    // Each system fails alone (HOR-1250): one that throws every frame costs itself, not every system after it.
    const guard = this.frameGuard;
    // Where the run's view centres in Tristram's map, held off its edge (HOR-2032), on the run's view (HOR-1650): the
    // field's spawns go round it. The camera's own eye is the screen's (draw).
    world.view.eye = this.tristramMap ? (this.tristramMap.walls.eye(player, world.view.halfW, world.view.halfH) ?? undefined) : undefined;

    guard.run('hero', () => {
      // The hero plants her feet until a kick lands (kick.ts), as D2's does; then she walks on as it plays out. One of the
      // scenery's containers (HOR-1117) she kicks open in stride: a clump of them would root her in the horde.
      const kicking = currentKick(world);
      const steered = this.steer(player, intent);
      // A skill that carries her never takes her past where a click is walking her (kit.ts reachAhead, HOR-372).
      player.goal = this.walkTarget;
      const move = kicking && !kicking.landed && kicking.target.opens === undefined ? { x: 0, y: 0 } : steered;
      const speed = player.speed * chillSlow(world);
      const fromX = player.x;
      const fromY = player.y;
      const walls = world.walls;
      let walled = false;
      if (walls) {
        // In Tristram's map (HOR-2032) she slides along its walls as in the camp, in steps of a few units so a slow
        // frame doesn't take her through one a subtile thick.
        const steps = Math.max(1, Math.ceil((SimMath.hypot(move.x, move.y) * speed * dt) / 4));
        for (let i = 0; i < steps; i++) {
          const next = walls.slide(player.x, player.y, (move.x * speed * dt) / steps, (move.y * speed * dt) / steps);
          player.x = next.x;
          player.y = next.y;
        }
        walled = SimMath.hypot(player.x - (fromX + move.x * speed * dt), player.y - (fromY + move.y * speed * dt)) > 0.01;
      } else {
        player.x += move.x * speed * dt;
        player.y += move.y * speed * dt;
      }
      // Sent somewhere she can't get to (past a wall in Tristram's map, or onto a tree or a boulder, whose footprint
      // pushes her out: scenery.ts collide), she stops once she's made no headway for a moment, as in the camp
      // (HOR-1393). Walking at it for good, she counted as steered: Charge and Herald only ran along her way, cut short
      // of the spot, and never from where she stood (HOR-2592). A kick that plants her feet or a freeze isn't stuck.
      if (!this.walkTarget) this.walkHeadway.clear();
      else if ((move.x || move.y) && speed > 0 && !this.walkHeadway.step(this.walkTarget, player.x, player.y, dt)) this.walkTarget = null;
      if (move.x || move.y) {
        // The pad's stick walks slower than full pace part way over (HOR-511): she still faces its way at full length.
        const length = SimMath.hypot(move.x, move.y);
        player.facingX = player.steerX = move.x / length;
        player.facingY = player.steerY = move.y / length;
        player.stillFor = 0;
      } else player.stillFor += dt;
      // A Terror tier's Healing -40% (HOR-548) takes it off Replenish Life.
      player.life = Math.min(player.maxLife, player.life + liveRegen(player) * healShare(world.terror?.affixes ?? []) * craftHealing(world) * dt);
      const poison = updatePlayerAfflictions(world, dt);
      // Poison Resist as D2's: on the dose's every tick.
      const poisonRaw = poison * player.damageTaken;
      const poisoned = poisonRaw * resisted(player, 'poison', resistPenaltyOf(this.world, 'poison'), terrorCaps(this.world));
      if (!DEBUG.god) {
        notePoison(world, poisoned);
        player.life -= poisoned;
      }
      if (PROBE) probePoison(world, poisoned, poisonRaw);
      player.hurtFlash = Math.max(0, player.hurtFlash - dt);
      player.animTime += dt;
      // By the stride of the run she's drawn with: her class's, or her wereform's.
      // Against a wall she runs no further than she gets.
      const vx = walls && dt > 0 ? (player.x - fromX) / dt : move.x * speed;
      const vy = walls && dt > 0 ? (player.y - fromY) / dt : move.y * speed;
      // Her own animations' timings: in a lockstep run from her class's manifest (gear.ts playTimings), never from
      // whichever look this machine's art has given her yet (HOR-7090: the server replays without the art).
      // A Druid's form too, which is only drawn there (playedForm).
      const form = this.playedForm();
      const timed = form ? null : this.playTimed(player.cls);
      player.stride += runFrames(vx, vy, dt, timed ? timed.stride : (form ?? this.heroLook).stride);
      this.moving = walls ? SimMath.hypot(player.x - fromX, player.y - fromY) > 0.01 : move.x !== 0 || move.y !== 0;
      // Where her steering took her (HOR-4307): from where the last frame left her, a Charge's dash and a knockback in.
      this.watchSteering({ source: this.steeredBy, want: steered, x: player.x, y: player.y, speed, dt, held: world.afflictions.frozen > 0 || move !== steered, walled });
      // D2's block lasts as long as the hero's BL plays (combat.ts blockHit).
      player.blockFrames = timed ? timed.BL : (form ?? this.heroLook).anims.BL?.framesPerDirection;
      // And her flinch as long as her GH (combat.ts hitRecovery); none when it wasn't extracted.
      player.getHitFrames = timed ? timed.GH : (form ?? this.heroLook).anims.GH?.framesPerDirection;
    });

    guard.run('director', () => this.director.update(world, dt));
    guard.run('enemies', () => updateEnemies(world, dt));
    guard.run('hostile missiles', () => updateHostileMissiles(world, dt));
    guard.run('terrain', () => this.updateTerrain(dt));
    // What the shrines do (their fireballs and explosions) and the class's own upkeep (summons, sentries, poison) are put
    // down to them by the balance probe, where nothing more particular is.
    world.source = 'shrine';
    guard.run('scenery', () => this.scenery.update(world, dt));
    world.source = null;
    // Tools of the Trade's lava pools (HOR-8111): no body steps into one; drawn round her.
    if (world.craft) {
      guard.run('lava', () => keepOutOfPools(world, dt));
      guard.run('lava art', () => (this.pools ??= new PoolView(this.layer)).update(world));
    } else this.pools?.clear();
    guard.run('world sounds', () => worldSounds.update(world, this.scenery.loopingProps()));
    // Scenery laid since over a chest or gear on the floor, or near a shrine: moved clear, so she can still walk onto it
    // (HOR-1070, HOR-2814).
    guard.run('floor', () => {
      const laid = this.scenery.takeLaidBlocks();
      resettleFloor(world, laid);
      this.scenery.shrines.resettle(laid, world);
    });
    // Passives at their level with what raises them now: gear, a Skill shrine, Battle Command (HOR-386).
    guard.run('passives', () => syncPassives(player, this.build.passives));
    this.keepVitality(world);
    if (world.mana) guard.run('mana', () => this.stepMana(world, dt));
    // Without ?mana, her D2 maximum mana as the globe has it, gear's lines in: what Energy Shield spends (HOR-2962), and
    // what her gear's mana lines refill it with (HOR-4932).
    else {
      player.manaMax = this.heroMana(player).maxMana;
      player.manaFuel = this.manaShown.fuel;
    }
    // In lockstep a skill fires whether its art is in or not (HOR-1650): asking starts it loading, and the drawing
    // shows a stand-in till it's in. Solo waits for it, as before.
    const cast = guard.run('skills', () => updateSkills(world, this.build, dt, (id) => this.classArt.ready(id) || this.bank.lockstep));
    // D2's Attack, while none of her skills is at work (HOR-420).
    const blow = guard.run('attack', () => updateAttack(world, this.build.skills, dt));
    guard.run('cast art', () => this.animateCast(cast ?? blow ?? null, dt));
    // A weapon blow that has just begun swings in D2's sound for the weapon in hand (HOR-768).
    guard.run('blow sounds', () => heroBlowSounds(world, heroHitClass(this.kit.id, this.equippedOf(this.kit.id)), dt, !!player.sprite.form));
    guard.run('projectiles', () => updateProjectiles(world, dt));
    guard.run('rings', () => updateRings(world, dt));
    guard.run('zones', () => updateZones(world, dt));
    guard.run('flashes', () => updateFlashes(world, dt));
    guard.run('missiles', () => updateMissiles(world, dt));
    guard.run('cosmetics', () => updateCosmetics(world, dt));
    guard.run('corpses', () => updateCorpses(world, dt));
    guard.run('timers', () => runTimers(world));
    // D2's Alt, the pad's SHOW ITEMS or Options' (HOR-726): every item on the floor named.
    world.showItems = this.input.altHeld || this.input.padItems || showItemsOption();
    guard.run('pickups', () => this.gainXp(updatePickups(world, dt)));
    // The Cow tier is the Terror tiers' own (HOR-551): a tier run's Griswold leaves no leg and no portal.
    if (!world.terror) guard.run('griswold', () => this.griswold?.update(world));
    // The Search for Cain (HOR-1634): its falls, stones and portal in Act I, its gibbet in Tristram. A Terror tier of Act I
    // plays it too (HOR-2230), its Tristram with it (HOR-2328): SearchWatch keeps it off the Moo Moo Farm.
    guard.run('search for cain', () => this.search?.update(dt));
    // And it gets trippier with time (cowTier.ts): its hue, its music, its moos.
    guard.run('cow trip', () => this.cowTrip.update(world, dt));
    world.source = `${this.kit.id} upkeep`;
    guard.run(`${this.kit.id} upkeep`, () => this.kit.update?.(world, dt));
    world.source = null;
    // Her mercenary (HOR-1680): after her class's upkeep, which runs the afflictions out first as it always has.
    guard.run('merc', () => updateMerc(world, dt));
    if (world.act === 0 && !this.ravenFell) guard.run('blood raven', () => this.noteRaven());
    // Gear's procs, charges and auras, and what its blows did to monsters (HOR-171).
    guard.run('gear skills', () => updateGearSkills(world, dt, (id) => this.classArt.lentReady(id) || this.bank.lockstep));
    // And her mercenary's gear's procs, cast from him (HOR-3552).
    guard.run('merc gear skills', () => castMercGear(world, (id) => this.classArt.lentReady(id) || this.bank.lockstep));
    // The treasure thief (HOR-2552), after everything that can hit, hold or shove him.
    // Neither in the training ground (HOR-3185).
    if (!world.training) guard.run('thief', () => this.updateThief(dt));
    // Krampus (HOR-9088), in a Christmas run.
    if (!world.training) guard.run('krampus', () => this.updateKrampus());
    // The act's Worldstone Shard (HOR-3194), if it has one.
    if (!world.training) guard.run('shattered light', () => this.shards.update(world, dt));
    // The training ground's kept result (HOR-9432): what the meter's window shows, read only.
    if (world.training) guard.run('training window', () => this.noteTraining());
    // The training ground's Larzuk (HOR-3185): walking up to him opens his menu.
    if (world.training && guard.run('trainer', () => this.updateTrainer(dt))) return;
    // After the skills, which turn the hero to what they hit: a kick under way keeps her facing the prop.
    guard.run('kick', () => this.kick(dt));
    guard.run('class art', () => this.classArt.collect(world));
    if (this.tristramMap) guard.run('tristram', () => this.updateTristramMap(dt));
    // Whatever the systems left non-finite is put right before the draw, which one NaN blacked out (HOR-1398).
    guard.run('finite', () => {
      const fixed = keepFinite(world);
      if (fixed.length) guard.fail('finite', new Error(`non-finite ${fixed.join(', ')}, put right`));
    });

    compact(world.enemies);
    compact(world.projectiles);
    compact(world.rings);
    compact(world.zones);
    compact(world.flashes);
    compact(world.missiles);
    compact(world.corpses);
    compact(world.hostiles);
    compact(world.pickups);
    if (PROBE) probeFrame(world);

    let actCleared: { timeUp: boolean; at?: { x: number; y: number } } | null = null;
    for (const event of world.events.splice(0)) {
      if (event.type === 'banner') {
        if (event.overhead) guard.run('events', () => this.hud.overhead(event.text));
        else guard.run('events', () => this.hud.banner(event.text, 'unique', { key: event.key }));
      }
      else if (event.type === 'chest') this.pendingChests.push(event.actBoss);
      // The Siege's golden boon chest (HOR-8746): one boon card owed, offered as a run level's hand is.
      else if (event.type === 'boonChest') this.boonChests(1);
      else if (event.type === 'act') guard.run('events', () => (event.shown ? this.actLine(event.index, event.farm) : this.introduceAct(event.index, event.farm, event.back)));
      else if (event.type === 'cloneCame') guard.run('events', () => this.cloneCame());
      else if (event.type === 'cloneSlain') guard.run('events', () => this.cloneFell(event.x, event.y));
      else if (event.type === 'primeSlain') {
        // The last of Uber Tristram's three (HOR-6185): the Torch and the Standard where he fell, the tier cleared there.
        // Once: their falls can come in one frame's events (a pause between them), each then seeing all three slain.
        if (!primesSlain(world) || actCleared || this.clearing) continue;
        guard.run('events', () => this.primesFell(event.x, event.y));
        actCleared = { timeUp: false, at: { x: event.x, y: event.y } };
      } else actCleared = { timeUp: !!event.timeUp };
    }
    // Once per act: a second actCleared (there shouldn't be one) can't open a second portal.
    if (actCleared && !this.clearing) {
      const { timeUp, at } = actCleared;
      guard.run('act cleared', () => this.actCleared(timeUp, at));
    }

    // Points banked before AUTO STATS was turned on (HOR-389) go as soon as it is.
    if (this.build.unspent && autoStats()) this.autoPlace(() => autoAssign(this.build, player));
    // Nothing in the training ground fights back (HOR-3185), and she never dies there: no time limit, no death, nothing
    // lost, and no level-ups or chests.
    if (world.training) {
      player.life = Math.max(1, player.life);
      return;
    }
    // A Terror tier's time limit (tierClock.ts, HOR-3409): a notice as its last minute begins, then the tier is lost as a
    // death. Its clock is the clear's, which the boss's fall stops: once he has fallen the tier is cleared.
    // Tools of the Trade's run has none (HOR-8111): its waves pause on their picks, and its end is The Smith's fall.
    const limit = world.terror && !world.craft && !world.siege && !this.won ? this.tierClock.step(this.difficultyTime()) : null;
    // The Siege's tier climbs with its clock instead (HOR-8155): no limit, no clear, only how deep the hero gets. Its clock
    // stands from an act boss's fall till a red portal's act begins (HOR-8616), so the wait at his portals climbs nothing.
    if (world.siege) this.updateSiege();
    if (limit === 'warn') this.hud.banner(TIME_WARNING_TEXT, 'rare', { key: 'tier-time', ms: 8000 });
    if (limit === 'over') return this.die(true);
    // Walked into a red portal and out again uncalled (HOR-4616): once a session, how to go through.
    this.hintPortal();
    // Once the act's boss has fallen the act is won: what's left on her (a poison, a burn) can't take its loot from her
    // (HOR-857). She stays on her last point of life.
    if (player.life <= 0 && this.clearing) player.life = Math.max(1, player.life);
    if (player.life <= 0) this.onLifeGone();
    // Tools of the Trade (HOR-8111): a wave's end opens its pick, The Smith's fall wins the item.
    else if (world.craft && this.updateCraft()) return;
    // Until the portal opens nothing else comes up; once it waits, chests and level-ups do, as anywhere (HOR-409).
    else if (this.clearing && (this.waitForPortal(dt) || (!this.clearing?.portal && !this.clearing?.exits))) return;
    // Into the cow portal where Griswold fell (HOR-375), once it has opened.
    else if (this.cowPortal && !this.clearing && this.cowPortal.portal.through(world, dt, world.time - this.cowPortal.at >= PORTAL_OPENING)) this.enterCowPortal();
    // Into the stones' portal to Tristram (HOR-1634), the same way.
    else if (!this.clearing && this.search?.portalReached(dt)) void this.travel('tristram');
    else if (world.act > 0 && world.time - world.actStart < ARRIVAL_HOLD) return;
    else if (this.pendingChests.length > 0) this.openChest();
    else if (this.pendingLevelUps > 0 || this.slotPicks.length > 0) this.offerLevelUp();
    // The Siege's run levels (HOR-8155): a hand of boons owed, after her own level-ups.
    else if (world.siege?.boons?.owed || world.siege?.boons?.chestOwed) this.offerBoons();
  }

  /**
   * The treasure thief (HOR-2552, thief.ts): the run's roll as it first plays, and from his second in his act, his
   * arrival (once his look is in, or THIEF_ART_WAIT late as a stand-in) and his chase. Once he has come the saved run
   * says so at once, so CONTINUE never brings him again.
   */
  private updateThief(dt: number) {
    const world = this.world;
    if (!this.thiefRolled) this.rollThief();
    const chase = this.thiefChase;
    if (chase) {
      const end = chase.update(world, dt);
      if (!end) return;
      this.thiefChase = null;
      if (end === 'escaped') this.hud.banner(THIEF_ESCAPED, 'unique', { key: 'thief' });
      return;
    }
    // His glow's art (thief.ts THIEF_GLOW) comes as his act does, once a page, as the hero's own glow's.
    if (world.thief && !world.thief.met && world.thief.act === world.act && !world.art.missiles[GLOW_OVERLAY]) this.loadGlow();
    if (!thiefDue(world.thief, world) || this.director.done || this.clearing) return;
    const actTime = world.time - world.actStart;
    if (!this.thiefArtIn() && actTime < world.thief!.at + THIEF_ART_WAIT) return;
    world.thief!.met = true;
    this.thiefChase = spawnThiefInto(world, viewCentre(world), simRandom() * Math.PI * 2);
    this.hud.banner(THIEF_ARRIVES, 'unique', { key: 'thief' });
    play('portal.open');
    if (this.runSaver.checkpoint()) writeSave(this.save);
  }

  /**
   * Krampus (HOR-9088, krampus.ts): whether the run is a Christmas run, decided as it first plays (christmas.ts
   * christmasRun: online by the server's start stamp, which its replay has too), and his roll from a stream of his own,
   * drawn only then; from his second, he comes. Whether its drops take Krampus's gifts, decided then too (christmas.ts
   * hornsDropRun): past the first event, or for a save that has finished the Stolen Presents (HOR-9455).
   */
  private updateKrampus() {
    const world = this.world;
    if (!this.krampusRolled) {
      this.krampusRolled = true;
      // The acts it plays from here, as the thief's: a fresh run's, a Terror tier's own; none on the Moo Moo Farm, in The
      // Siege (its acts are its portals') or Tools of the Trade's run.
      const acts = world.farm || world.siege || world.craft ? [] : world.terror ? [world.act] : ACTS.slice(world.act).map((_, i) => world.act + i);
      const roll = christmasRun(this.onlineRun?.ticket.now ?? null, DEBUG.christmas) ? rollKrampus(acts, world.random.apart(KRAMPUS_SALT), !!world.terror) : null;
      if (roll) world.krampus = roll;
      if (hornsDropRun(this.onlineRun?.ticket.now ?? null, DEBUG.christmas, hideGiven(this.save))) world.hornsDrop = true;
    }
    if (!krampusDue(world.krampus, world) || this.director.done || this.clearing) return;
    if (!this.monsterArtIn(KRAMPUS_KIND) && world.time - world.actStart < world.krampus!.at + KRAMPUS_ART_WAIT) return;
    world.krampus!.met = true;
    spawnKrampusInto(world, viewCentre(world), simRandom() * Math.PI * 2);
    this.hud.banner(KRAMPUS_ARRIVES, 'unique', { key: 'krampus' });
    play('portal.open');
    if (this.runSaver.checkpoint()) writeSave(this.save);
  }

  /** Whether a monster's look is in to draw it, or isn't coming (none extracted); a lockstep run never waits on it. */
  private monsterArtIn(kind: string) {
    const look = monsterType(kind).look;
    const anims = look ? this.world.monsters.anims(look) : null;
    return !look || this.bank.lockstep || !!(anims?.WL ?? anims?.NU);
  }

  /** Whether the treasure thief's look is in to draw him in, or isn't coming (none extracted). */
  private thiefArtIn() {
    const look = monsterType(THIEF_KIND).look;
    const anims = look ? this.world.monsters.anims(look) : null;
    // A lockstep run never waits on this machine's art (HOR-1650).
    return !look || this.bank.lockstep || !!(anims?.WL ?? anims?.NU);
  }

  /**
   * The run's treasure thief rolled (HOR-2552, thief.ts rollThief), as it first plays: in one of the acts it plays from
   * here (none on the Moo Moo Farm, nor in any Terror run: he moved to The Siege, HOR-8179, the owner's decision), by
   * the save's runs without one, which a Terror run leaves as it was. ?thief has one for sure, outside Terror.
   */
  private rollThief() {
    this.thiefRolled = true;
    const world = this.world;
    // A Terror tier's run meets him in its act (HOR-8852: the Pit's switch off, PIT, as before HOR-8179); with it on,
    // none (he moved to The Siege). Never The Siege's own roll, whose thief is its portals' (HOR-8155, siege.ts
    // rollDoors), nor Tools of the Trade's run or the training ground.
    const tier = world.terror && !world.siege && !world.craft && !world.training;
    const thiefTier = tier && !PIT.on;
    if (DEBUG.thief !== null && !world.farm && (!world.terror || thiefTier)) {
      world.thief = { act: world.act, at: DEBUG.thief };
      return;
    }
    const acts = world.farm || (world.terror && !thiefTier) ? [] : world.terror ? [world.act] : ACTS.slice(world.act).map((_, i) => world.act + i);
    const { roll, dry } = rollThief(this.save.thiefDry ?? 0, acts);
    if (dry) this.save.thiefDry = dry;
    else delete this.save.thiefDry;
    if (roll) world.thief = roll;
    writeSave(this.save);
  }

  /** Blood Raven fallen in Act I (HOR-1680): the class's first Rogue is free at Kashya's, if it has never hired one. */
  private noteRaven() {
    if (!this.world.enemies.some((e) => e.dead && e.life <= 0 && e.type.behaviour === 'bloodRaven')) return;
    this.ravenFell = true;
    if (!bloodRavenFell(this.save, this.kit.id)) return;
    writeSave(this.save);
    this.hud.banner('Kashya will lend you a Rogue Scout for free', 'unique', { key: 'free-rogue' });
  }

  /**
   * The act boss has fallen (HOR-132). Its death plays out and its loot lands while the act empties around the hero:
   * nothing more spawns, and what's left falls in a short wave that leaves its experience and nothing else (HOR-489).
   * Gems and gold still come to the hero; the portal opens after, the act's smith beside it.
   */
  private actCleared(timeUp = false, at?: { x: number; y: number }) {
    const world = this.world;
    // Where the act boss fell, or the last of Uber Tristram's three (HOR-6185, `at`).
    const boss = at ?? world.actBoss ?? world.player;
    this.clearing = { at: world.time, x: boss.x, y: boss.y, portal: null, portalAt: 0, told: 0, ...(timeUp && { timeUp }) };
    // The field falls in a wave out from where he fell, and nothing more comes (HOR-489).
    this.director.clear(world, boss);
    // The act's smith comes with the portal: her art and her words are fetched meanwhile.
    const smith = this.portalSmith();
    if (smith) {
      void smithArt(smith);
      loadSounds((key) => key === greeting(smith) || key === farewell(smith));
    }
    // And the next act's lights and shrines, now that the portal is on its way (HOR-706).
    if (!world.farm) this.scenery.nextAct();
    // The cow portal goes with Act I's boss: the act it leads back to is over (HOR-375). So do the Cairn Stones and the
    // portal they opened (HOR-1634), and none rise after him (HOR-2515).
    this.closeCowPortal();
    this.search?.endAct();
    if (!timeUp) rumble('boss');
    // The hero's word over Andariel, Diablo and Baal, as D2's heroes have one (the Secret Cow Level ends with none).
    if (!world.farm) this.speakLater(actMoment(world.act, 'Boss'), BOSS_LINE_DELAY);
    // Online (HOR-7089), a boss's fall goes to the server at once.
    this.onlineRun?.event('boss', { act: world.act + 1, last: lastBoss(world), ...(world.terror && { tier: world.terror.tier }) });
    // Baal's, or a Terror tier's boss's (HOR-965): the win is the save's as he falls, his screen through the portal.
    if (lastBoss(world)) this.bossFell();
    // Any other act boss's fall wins his act (HOR-1340): the run is saved past him, at the next act's start with his
    // chest, so CONTINUE never brings him back. Not out of the Secret Cow Level, whose portal leads back to its act.
    // The Siege's (HOR-8155): its jump and its four portals, the run saved past him at once (HOR-8617, siegeActDone).
    else if (world.siege) this.siegeActDone();
    else if (!world.farm && !this.offRecord) attempt('act won: run save', () => this.runSaver.actWon(world.act + 2));
  }

  /**
   * Tyrael speaks (HOR-3194): his line, the shards rising off the hero and fading, D2's quest chime, and his wings the
   * save's, worn at once by the hero who brought them.
   */
  private tyraelSpeaks(tyrael: TyraelView) {
    const { player } = this.world;
    tyrael.speak(player, this.art.gems[Math.min(3, this.art.gems.length - 1)]);
    play('quest.done');
    if (!grantWings(this.save, this.kit.id)) return;
    writeSave(this.save, true);
    this.fetchWings();
  }

  /** Tyrael's wings' frames and their button's picture (wings.ts), fetched once they're the save's. */
  private fetchWings() {
    void loadWings();
    void wingsPicture().then((picture) => (this.wingsPicture = picture));
  }

  /** The Shattered Light's lights on the floor (HOR-3194): the act's shard where it lies, Tyrael by Baal's portal. */
  private questLights() {
    const out: ReturnType<Lighting['beacons']>[number][] = [];
    const shard = this.shards.light();
    if (shard) out.push(shard);
    const tyrael = this.clearing?.tyrael;
    if (tyrael) out.push(tyrael.glow());
    return out;
  }

  /** What the act's Worldstone Shard asks of the run (HOR-3194, shardView.ts ShardHost). */
  private shardHost(): ShardHost {
    const game = this;
    return {
      place: () => {
        const world = game.world;
        if (!world || world.farm || world.tristram) return null;
        return { act: world.act, difficulty: game.difficulty, tier: world.terror?.tier ?? 0 };
      },
      seed: () => game.world.light ?? 0,
      found: () => shardsFound(game.save),
      take: () => {
        // As Cain's quests (quests.ts cleanPage): a run that counts for none takes no shard, but a dev build's trying
        // the quest with ?shard or ?shards.
        if (game.tainted && !(import.meta.env.DEV && (DEBUG.shard || DEBUG.shards !== null))) return null;
        const count = takeShard(game.save);
        writeSave(game.save, true);
        // The Quest Log has a new line: its first, and its last.
        if (count === 1 || count === 10) game.hud.flashQuests(true);
        return count;
      },
      clear: (at) => game.world.clearOfProps?.(at.x, at.y, 16, game.world.player) ?? at,
      guard: (at) => void game.director.guardPack(game.world, at),
      get near() {
        return import.meta.env.DEV && DEBUG.shard;
      },
    };
  }

  /** Tyrael's wings on the hero while she wears them (HOR-3194, wings.ts): never in a wereform, nor as she falls. */
  private renderWings(player: Player) {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, Math.max(0, now - this.wingsAt));
    this.wingsAt = now;
    const on = wingsWorn(this.save, player.cls) && this.deathTime === null && !player.sprite.form;
    this.heroWings.update(player.sprite, player.facingX, player.facingY, dt, on);
  }

  /**
   * The smith by the act's portal (HOR-489, smith.ts), or null: by the last boss's too (HOR-3375), Larzuk by Baal's and
   * the tier's act's smith by a Terror tier boss's, the Cow tier's King's Charsi, so a full inventory is sold or swapped
   * before his screen. None on the Secret Cow Level's way back.
   */
  private portalSmith() {
    const world = this.world;
    return smithFor(world.act, world.farm && !lastBoss(world));
  }

  /**
   * The beat after the act boss's death: the portal opens with the act's smith beside it (HOR-489), then the hero walks
   * in or the wait runs out; walking up to the smith opens her window meanwhile. Baal's and a Terror tier's boss's
   * portal (HOR-965) leads to his screen. True once the run has moved on (travel or his screen) or is held by her window.
   */
  private waitForPortal(dt: number) {
    const world = this.world;
    // An endgame level's end (HOR-8286, The Siege's first, HOR-8155): its portals in a row, taken only by a click, a tap
    // or the pad.
    if (this.exitsHere()) return this.waitAtExits(dt);
    const clearing = this.clearing!;
    const since = world.time - clearing.at;
    // Its loot lies where it fell, by the hero, and once it opens the portal and the act's smith stand a few strides off
    // (HOR-489), where she goes next: the notices keep out of their way.
    const keepClear = clearing.portal ?? clearing;
    this.hud.noticesClearOf(keepClear.y < world.player.y ? 'above' : 'below');
    // The portal waits for her (HOR-409, actPortal.ts): she walks in when the floor is picked up, the field quiet
    // (HOR-489); only a long backstop, shown on the stamina bar and counted down at its end, takes her anyway.
    // Through it once called (a click, a tap, the pad's interact) or stood in a second (HOR-3782): a step into it isn't.
    const opened = clearing.portal ? world.time - clearing.portalAt : null;
    // A Terror tier's never takes her (HOR-2527): its loot waits for her, however long she's away.
    const step = portalStep(since, opened, !!clearing.portal?.through(world, dt, opened !== null && opened >= PORTAL_OPENING), !world.terror);
    if (step.kind === 'beat') return false;
    // The act's experience comes to her as the portal opens (HOR-911), as a Scroll of Telekinesis pulls it: the gems the
    // field left in its last wave fly in, and their level-ups come while the portal waits, rather than unseen on the
    // way through it (sweepFloor). Its gold comes with them (HOR-835); its gear stays where it fell. Any a straggler
    // leaves after come too.
    pullActFloor(world);
    if (step.kind === 'open') {
      // A few strides from his body, away from his loot (HOR-489): the pile and the way on are two clear places.
      const loot = this.lootAround(clearing);
      const sight = this.sight();
      // Tristram's portal back stands where she came in (HOR-2032), as D2's red portal does in its map, or as near it as
      // her screen allows (portal.ts), on its streets.
      const back = this.tristramMap?.arrival;
      const spot = back ? this.clearSpot({ x: back.x + PORTAL_BACK_OFF.x, y: back.y + PORTAL_BACK_OFF.y }) : this.clearSpot(portalSpot(clearing, loot, sight));
      clearing.portal = new Portal(world, spot.x, spot.y);
      clearing.portalAt = world.time;
      play('portal.open');
      // With all ten Worldstone Shards, Tyrael beside it after Baal, once (HOR-3194, tyrael.ts).
      if (tyraelDue(this.save, world)) {
        const at = this.clearSpot(tyraelSpot(clearing.portal, sight));
        clearing.tyrael = new TyraelView(world, at.x, at.y);
        clearing.tyraelWalkUp = new SmithWalkUp();
        loadSounds((key) => key === 'quest.done');
      }
      // The act's smith on the portal's other side, Larzuk after Baal (HOR-3375): away from Tyrael when he stands there.
      const smith = this.portalSmith();
      if (smith) {
        const tyrael = clearing.tyrael;
        const at = this.clearSpot(tyrael ? smithSpotBeside(clearing.portal, tyrael, loot, sight) : smithSpot(clearing.portal, clearing, loot, sight));
        clearing.smith = new SmithView(world, smith, at.x, at.y);
        clearing.walkUp = new SmithWalkUp();
      }
      // Both cast their shadows when both stand there.
      const casters = [clearing.smith?.sprite, clearing.tyrael?.sprite].filter((sprite) => sprite !== undefined);
      if (casters.length) this.shadows.casters = casters;
      // The floor's unopened chests open on their own with Options' AUTO OPEN CHESTS (openChests.ts), queued as a chest
      // the hero walked onto, before the gear takes the pile's spots. Then its gear (and any chest left) flies to a pile
      // round her (HOR-8004), still on the floor for her to pick up, off the portal's gate and clear of who stands by it;
      // with Options' PULL LOOT off (HOR-8113) they lie where they fell.
      this.queueEndChests(world);
      const standing = [clearing.smith, clearing.tyrael].filter((s) => s !== undefined && s !== null);
      if (endPull()) pullEndPile(world, offThePile(clearing.portal, standing));
      // Out of the Secret Cow Level (HOR-375), the portal leads back to the act it was opened in; Baal's to Harrogath.
      this.hud.banner(`A portal to ${portalTo(world, ACT_NUMERALS)} has opened`);
      return false;
    }
    if (step.kind === 'travel') {
      // Baal's (HOR-965): his screen's ways on, rather than the next act. A Terror tier's end has its portals instead
      // (HOR-8286, waitAtExits).
      if (lastBoss(world)) {
        play('portal.enter');
        this.victory();
      } else void this.travel(world.farm ? 'back' : 'act');
      return true;
    }
    // As the pile's pieces leave the floor — picked up, or sold — the next out of the pile flies into the freed spot, or
    // a further spot when none's free (pickups.ts refillEndPile).
    if (clearing.portal && endPull()) refillEndPile(world, offThePile(clearing.portal, [clearing.smith, clearing.tyrael].filter((s) => s !== undefined && s !== null)));
    this.tendTyrael(dt);
    if (this.tendSmith(dt)) return true;
    // The backstop's last seconds, counted down so the pull through isn't a surprise.
    const second = countdownSecond(step.left);
    if (second !== null && second !== clearing.told) {
      clearing.told = second;
      this.hud.banner(`The portal takes you in ${second}…`, 'normal', { key: 'portal-countdown' });
    }
    return false;
  }

  /**
   * AUTO OPEN CHESTS at an act's end (openChests.ts): with it on, the floor's unopened chests open as its portal opens
   * (pickups.ts openEndChests), their chest events queued into the run's pending chests here in the tick they open: the
   * frame's event pass already ran, and a run checkpoint saved before the next one must keep them (runSave.ts capture).
   */
  private queueEndChests(world: World) {
    if (!openChests() || openEndChests(world) === 0) return;
    const chests = world.events.filter((e) => e.type === 'chest');
    if (chests.length === 0) return;
    for (const e of chests) if (e.type === 'chest') this.pendingChests.push(e.actBoss);
    const rest = world.events.filter((e) => e.type !== 'chest');
    world.events.length = 0;
    world.events.push(...rest);
  }

  /**
   * Tyrael after Baal (HOR-3194), by his portal or a Terror tier's row of them (HOR-8944): lit under the pointer until he
   * has spoken; walking up to him, he speaks.
   */
  private tendTyrael(dt: number) {
    const clearing = this.clearing;
    const tyrael = clearing?.tyrael;
    if (!tyrael) return;
    tyrael.update(dt);
    const { hover } = this.input;
    const { x, y } = this.layer.position;
    tyrael.light(!tyrael.spoke && !!hover && onTyrael((hover.x - x) / this.scale - tyrael.x, (hover.y - y) / this.scale - tyrael.y));
    const { player } = this.world;
    if (!tyrael.spoke && clearing.tyraelWalkUp?.step(player.x - tyrael.x, player.y - tyrael.y)) this.tyraelSpeaks(tyrael);
  }

  /**
   * The smith by the level's end (HOR-489): her idle plays on, and walking up to her opens her window, the run held while
   * it's open. True when it opened.
   */
  private tendSmith(dt: number) {
    const world = this.world;
    const smith = this.clearing?.smith;
    if (!smith) return false;
    smith.update(world, dt);
    // Lit under the mouse, as D2 lights an NPC (HOR-1046): where a click would call on her.
    const { hover } = this.input;
    const { x, y } = this.layer.position;
    smith.light(!!hover && onSmith((hover.x - x) / this.scale - smith.x, (hover.y - y) / this.scale - smith.y));
    const { player } = world;
    if (!this.clearing?.walkUp?.step(player.x - smith.x, player.y - smith.y, !!this.turnNow?.loot) || !this.walkUpTrade) return false;
    this.openSmith(smith.id);
    return true;
  }

  /**
   * Through the portal to the next act (HOR-132), as D2 goes between areas: the screen fades to black, D2's loading
   * screen opens its door while the next act sets up and its art comes in, and the act fades in under its title card
   * and music. The run stands still throughout ('travel'), so nothing hurts and no timer runs; the act's clock starts
   * as it comes into view. The floor's gems, gold and chests come along, the chests to open once the act is in; its gear
   * stays behind with the act (HOR-1238).
   *
   * The same way (HOR-375): into the Secret Cow Level through the cow portal (`farm`), back to Act I where the hero left
   * it (`back`), and past Baal into the next difficulty's Act I with the whole run (`difficulty`). A saved run goes
   * `into` its own act (resume.ts restoreRun), its act one of ACTS all the while, as the frames go on drawing it.
   */
  async travel(to: 'act' | 'farm' | 'back' | 'difficulty' | 'tristram' = 'act', into?: number) {
    const world = this.world;
    // The act's input log ends as she leaves it, before the floor's swept (HOR-7086).
    this.finishInputLog();
    this.travelling = to;
    const run = this.runId;
    this.state = 'travel';
    this.walkTarget = null;
    this.moving = false;
    world.player.action = null;
    play('portal.enter');
    // Into Tristram or the Cow Level the act's gear waits for her (HOR-4733); through any other portal it stays behind.
    attempt('travel: floor', () => this.sweepFloor(to === 'tristram' || to === 'farm'));
    await this.veil.down(FADE_OUT);
    if (run !== this.runId) return;
    // Online (HOR-7089): what the run did up to the portal goes to the server, checked, and the next act's seed comes
    // back, only now. Without it the run can't go on: it's over (onlineEnded takes her to the camp).
    const online = this.onlineRun;
    if (online) {
      const seed = await online.nextAct();
      if (run !== this.runId) return;
      if (seed === null) {
        if (this.onlineRun === online) this.onlineEnded(online, online.over ?? { reason: 'silence', ranked: false });
        return;
      }
    }
    // Whatever fails behind the loading screen (a step that throws, art that won't decode or upload) is noted and the
    // rest goes on: the act comes in with what loaded, stand-ins or bare ground for the rest, and the veil always
    // lifts. A throw here used to leave the run in 'travel' behind a black veil for good (HOR-197).
    try {
      // The fallen act's music and ambience fade under the loading screen; the next act's start as it comes into view.
      playMusic(null);
      this.clearing?.portal?.remove();
      this.clearing?.exits?.remove();
      // A Siege's act comes in at the tier its clock stands at (HOR-8155).
      this.syncSiege();
      this.leaveSmith();
      this.clearing = null;
      this.hud.noticesClearOf(null);
      // Out of Tristram any way but into it: back to Act I, or through a Siege's door on to another act (HOR-9069: its
      // end closes the Siege's act, cainGone). Read before the director moves the world on (farmToAct drops `tristram`).
      const leavingTristram = to === 'back' || (!!world.tristram && to !== 'tristram');
      // The Search for Cain's things stay with the act (HOR-1634): the Tree, the stones and their portal; Tristram's
      // gibbet with Tristram.
      attempt('travel: the search for cain', () => {
        if (leavingTristram) this.search?.leaveTristram();
        if (to !== 'back') this.search?.leaveAct();
      });
      // Tristram's map goes as she leaves it (HOR-2032), its art, walls and fires' light with it: a Siege's door kept them
      // over the next act's ground (HOR-9069).
      if (leavingTristram) attempt('travel: out of tristram', () => this.leaveTristramMap());
      // D2's own map of it (HOR-2032), while the loading screen comes up: an extraction from before it has none, and
      // Tristram is then laid on Act I's grass as it was.
      let tristram: TristramArt | null = null;
      // Uber Tristram (HOR-6185) is a tier's run on the same map, from its start.
      const finale = to === 'act' && !!world.terror?.finale;
      // Online its numbers whatever its pictures do (HOR-8071, tristramForTravel): its map is what plays, and the replay lays it.
      if (to === 'tristram' || finale) tristram = await tristramForTravel(this.bank.lockstep, TRAVEL_LOAD_LIMIT * 1000);
      if (run !== this.runId) return;
      if (to === 'tristram') {
        // As into the farm (HOR-375): saved as the act it was taken from began, so CONTINUE starts Act I over. Its
        // monsters at the level of the area she left, at their whole life: levels.txt Tristram's are Act I's own. From a
        // Terror tier (HOR-2230), the tier's, its drops too. A ?terror= test run is never saved (HOR-558), nor here.
        this.parkCowPortal();
        if (!this.terrorDebug) attempt('travel: run save', () => this.runSaver.actBegan(world.act + 1, this.pendingChests.length));
        const level = { level: world.terror?.level ?? dropItemLevel(world.act, world.time - world.actStart, world.difficulty), normal: dropItemLevel(world.act, world.time - world.actStart), share: 1 };
        attempt('travel: tristram', () => this.director.enterFarm(world, level, true));
      } else if (to === 'farm') {
        this.closeCowPortal();
        // Saved as the act it was taken from began (HOR-375): CONTINUE starts that act over, as from any act.
        attempt('travel: run save', () => this.runSaver.actBegan(world.act + 1, this.pendingChests.length));
        // The farm's monster level (HOR-375): D2's in a run continued past Baal, else the area the hero left's.
        const area = { level: dropItemLevel(world.act, world.time - world.actStart, world.difficulty), normal: dropItemLevel(world.act, world.time - world.actStart) };
        attempt('travel: farm', () => this.director.enterFarm(world, farmLevel(world.difficulty, this.continuedAt !== null, area)));
      } else if (to === 'back') attempt('travel: back from the farm', () => this.director.leaveFarm(world));
      else if (to === 'difficulty') attempt('travel: next difficulty', () => this.enterNextDifficulty());
      else if (world.terror?.cow && (!world.farm || world.siege)) {
        // The Cow tier (HOR-551): into the Moo Moo Farm, at the tier's monster level, in place of its act.
        this.closeCowPortal();
        const terror = world.terror;
        attempt('travel: the Cow tier', () => this.director.enterFarm(world, tierFarm(terror)));
      } else if (world.siege && world.farm) {
        // Out of a Siege's Moo Moo Farm into the act its red portal named (HOR-8155).
        attempt('travel: out of the farm', () => this.director.farmToAct(world, into ?? 0));
      } else {
        this.closeCowPortal();
        attempt('travel: next act', () => this.director.nextAct(world, into));
      }
      const area = attempt('travel: terrain', () => this.enterAct(!!tristram))?.area;
      const art = area
        ? [settled('travel: floor art', () => this.ground.setArea(this.floorOf(area))), settled('travel: scenery', () => this.scenery.setAct(world, area.scenery))]
        : [];
      // The hero arrives standing, facing the camera, as D2's do out of a portal; her mercenary at her side, healed
      // as D2's is in town (HOR-1680), and the act opens its type of hireling at Kashya's for the whole save.
      world.player.facingX = 0;
      world.player.facingY = 1;
      healMerc(world);
      if (!world.farm && !world.training) reachAct(this.save, world.act);
      // Never waits past TRAVEL_LOAD_LIMIT, whatever stalls: the act comes in, and any art still on its way follows.
      const ready = within(Promise.all([...art, this.actReady(run)]), TRAVEL_LOAD_LIMIT * 1000);
      const frontend = this.frontend;
      if (frontend) await within(settled('travel: loading screen', () => frontend.loading(ready)), (TRAVEL_LOAD_LIMIT + 5) * 1000);
      else await ready;
      // Laid once the area's scenery is: Tristram's map round her (HOR-2032), its gibbet at its preset spot, or in its
      // middle on the grass; the cow portal again back from it (HOR-1634).
      const map = tristram as TristramArt | null;
      if (run === this.runId && to === 'tristram' && map) attempt('travel: tristram', () => this.layTristramMap(map));
      // Uber Tristram's three come where its gibbet stands (HOR-6185, uberTristram.ts), none laid; on Act I's grass
      // (an extraction without the map), a little ahead of her.
      if (run === this.runId && finale) attempt('travel: uber tristram', () => this.layFinale(map));
      if (run === this.runId && to === 'tristram') attempt('travel: the gibbet', () => this.search?.enterTristram());
      if (run === this.runId && to === 'back') attempt('travel: the cow portal', () => this.unparkCowPortal());
      if (run === this.runId && to === 'back') attempt('travel: floor', () => (unparkFloor(world), this.refilter()));
    } catch (error) {
      noteError('travel', error);
    }
    if (run !== this.runId) return;
    attempt('travel: loading screen', () => this.frontend?.hide());
    this.state = 'playing';
    this.syncRunActive();
    // A Siege's act's time, what a fast act's jump goes by, counts from here (HOR-8155), and its clock, stopped at the
    // boss's fall while his portals waited, runs again, its start moved on by the wait (HOR-8616, siege.ts siegeResumes):
    // before the act's save below, so what it keeps runs from here.
    if (world.siege) {
      siegeResumes(world.siege, world.time);
      world.siege.actAt = world.time;
    }
    // The run is saved as each act begins (HOR-314), for CONTINUE to start it over there; a continued difficulty's Act
    // I too (HOR-375). Into the farm it was saved as it left (above); back from it, the saved run stays that one.
    // A ?terror= test run isn't (HOR-558).
    // A Hardcore act's start on her life record first, so the save it writes holds it (HOR-3540).
    if ((to === 'act' || to === 'difficulty') && !this.offRecord) attempt('travel: hardcore act', () => this.hcActBegan());
    if ((to === 'act' || to === 'difficulty') && !this.offRecord) attempt('travel: run save', () => this.runSaver.actBegan(world.act + 1, this.pendingChests.length));
    // The act's start saved in memory but refused by the browser (HOR-591): said as it begins, not found out later.
    if (!saveWritable()) this.hud.banner(unwritableLine(), 'rare', { key: 'unsaved', ms: 10000 });
    performance.mark(to === 'farm' ? 'd2s:cows' : to === 'tristram' ? 'd2s:tristram' : `d2s:act${world.act + 1}`);
    // The balance harness's checkpoint of the act's start (checkpoint.ts), in dev builds: an act a portal leads into.
    if (import.meta.env.DEV && to === 'act') attempt('travel: checkpoint', () => this.actStarted?.());
    void this.veil.up(FADE_IN);
  }

  /**
   * Where `world`'s run is, as its screens and reports say it: the Moo Moo Farm or Tristram (sideName), a Pandemonium
   * level or Uber Tristram by its name (HOR-6176, HOR-6185: "Act I", their stand-in act's, read as a plain tier's), else
   * its act, "Act IV", with its area after it for `area`.
   */
  private runPlace(world: World, area = false) {
    if (world.farm) return sideName(world);
    if (world.terror?.uber) return UBERS[world.terror.uber].name;
    if (world.terror?.finale) return FINALE_NAME;
    const act = `Act ${ACTS[world.act]?.numeral ?? world.act + 1}`;
    return area && this.terrain ? `${act} ${this.terrain.here.area.name}` : act;
  }

  /**
   * The act's terrain as it opens (a new run, or through the portal): the area it starts in, shown straight away.
   * `tristramMap`: Tristram is laid as D2's own map (HOR-2032), with no scenery round it.
   */
  private enterAct(tristramMap = false) {
    const world = this.world;
    // The act's own random numbers (HOR-1647), from the run's seed, the act and how many times it began; online, from
    // the act's seed the server gave as it began (HOR-7089).
    this.onlineActSeed = this.onlineRun?.takeSeed() ?? null;
    world.random.actBegan(this.actStream(), this.onlineActSeed ?? undefined);
    // Its input log begins (HOR-7086), the last act's ended as she left it (travel).
    this.beginActLog();
    const uber = world.terror?.uber;
    const stretch = world.craft
      ? craftStretch()
      : world.training
      ? trainingStretch()
      : world.tristram || world.terror?.finale
        ? tristramStretch(world.act, tristramMap)
        : world.farm
          ? farmStretch(world.act)
          : uber
            ? uberStretch(uber)
            : stretchAt(world.act, world.time - world.actStart);
    this.terrain = { stretch, here: stretch, border: null };
    this.director.here = { name: stretch.area.name, end: stretch.end };
    this.lightArea(stretch, true);
    return stretch;
  }

  /**
   * Which stream of the run's numbers the act opening now draws from (HOR-1647, SimRandom.actBegan): its act, apart for
   * each kind of act that shares the number (the cow level, Tristram and the finale, an uber level, the training ground).
   */
  private actStream() {
    const world = this.world;
    const uber = world.terror?.uber;
    if (uber) return 100 + UBER_LEVELS.indexOf(uber);
    const kind = world.craft ? 5 : world.training ? 4 : world.tristram || world.terror?.finale ? 3 : world.farm ? 2 : 1;
    return kind * ACTS.length + world.act;
  }

  /**
   * Follows the act through D2's areas (terrain.ts): loads the next area's floor and scenery ahead of time, and when the
   * act moves into it, lays them out beyond a Border just past the screen's edge all round, which the ground and the
   * scenery both follow. The hero walks over it into the next area; if she doesn't, it closes in on her until the last
   * area's ground is gone (AREA_CLOSE), and the last area's art goes.
   */
  private updateTerrain(dt: number) {
    const world = this.world;
    const terrain = this.terrain;
    // The Moo Moo Farm (HOR-215) is one area throughout, as the training ground is (HOR-3185) and a Pandemonium level
    // (HOR-6176); the next act's comes in behind the loading screen.
    if (!terrain || world.farm || world.training || world.terror?.uber || world.terror?.finale || world.craft) return;
    const actTime = world.time - world.actStart;
    const stretch = stretchAt(world.act, actTime);
    terrain.stretch = stretch;
    const { ground, scenery } = this;
    const border = terrain.border;
    if (border) {
      // The act has moved on again before this one closed (its art came late): it closes the rest of the way quickly.
      if (stretch !== border.to) border.duration = Math.min(border.duration, border.time + AREA_HURRY);
      // Steadily, at whatever pace closes the rest by its time: a hurry speeds it up, never jumps it on.
      const step = Math.min(1, dt / Math.max(dt, border.duration - border.time));
      border.time = Math.min(border.duration, border.time + dt);
      border.edge.radius += (border.until - border.edge.radius) * step;
      // She's over it once she stands on more of the next area's ground than the last's: halfway across its band, where
      // the edge runs (borderEdge.ts).
      const { player } = world;
      if (terrain.here !== border.to && borderDistance(player.x, player.y, border.edge) > border.edge.radius + BLEND_BAND / 2) this.cross(border.to);
      if (border.time >= border.duration) {
        // Closed in all the way: if it reached her before she reached it, that was her crossing.
        if (terrain.here !== border.to) this.cross(border.to);
        ground.finishBlend();
        scenery.finishBlend();
        terrain.border = null;
      }
    }
    if (!terrain.border && stretch !== terrain.here) {
      const area = stretch.area;
      const changes = !sameLook(area, terrain.here.area);
      // A lockstep run never waits on the floor's tiles, only drawn (HOR-7086): its border comes when the act says.
      if (changes && !((this.bank.lockstep || ground.isReady(area.floor)) && scenery.isReady(area.scenery))) {
        // Late (a debug start, a slow connection): it's laid out as soon as it's in.
        ground.preload(area.floor);
        scenery.preload(area.scenery);
        return;
      }
      const edge = this.borderAround(world.player);
      // Gone by the time the act moves on again, or within AREA_CLOSE: the last stretch of an act runs on to its boss.
      const duration = Math.max(AREA_CLOSE_MIN, Math.min(AREA_CLOSE, stretch.end - actTime));
      // From just past the screen's edge (nothing of the next area on it yet) until none of the last area is left.
      const until = -Math.min(edge.halfW, edge.halfH) - BORDER_SLACK - BLEND_BAND;
      terrain.border = { to: stretch, edge, until, time: 0, duration };
      // Neighbouring areas that look alike still have a border, just not one that shows.
      if (changes) {
        ground.blendTo(area.floor, edge);
        scenery.blendTo(area.scenery, edge);
      }
    }
    // What comes next: in this act, its next area; from its last, the next act's first, once the act boss has fallen
    // (HOR-706: not for a hero who falls to him or leaves; its floor and scenery are in by the portal, or under the
    // loading screen).
    const next = nextLook(stretch);
    if (!next) return;
    if (next.act !== world.act && !this.director.done) return;
    const until = next.act === world.act ? next.start - actTime : ACT_LENGTH - actTime;
    if (until < AREA_PRELOAD) {
      ground.preload(next.area.floor);
      scenery.preload(next.area.scenery);
    }
  }

  /** A border around the screen as it stands, just far enough out that none of the next area shows on it yet. */
  private borderAround(player: Player): Border {
    const { halfW, halfH } = this.world.view;
    // A tile's diamond reaches half a tile (80 units) past its centre.
    return { x: player.x, y: player.y, halfW, halfH, radius: BORDER_SLACK + 80 };
  }

  /**
   * The hero has walked into the next area (or it has closed in on her, HOR-163): its name shows, and its monsters and
   * ambience take over from the last one's (Director.here).
   */
  private cross(stretch: Stretch) {
    const terrain = this.terrain!;
    terrain.here = stretch;
    this.director.here = { name: stretch.area.name, end: stretch.end };
    this.hud.banner(stretch.area.name, 'normal', { key: 'area' });
    this.lightArea(stretch);
  }

  /**
   * Lights the field as the area she stands in (HOR-4915, lighting.ts areaAmbient): at once as an act opens, easing in
   * as she crosses into the next. The Moo Moo Farm and Tristram are Act I's areas, whichever act leads to them.
   */
  private lightArea(stretch: Stretch, snap = false) {
    const world = this.world;
    const act = world.farm || world.tristram ? 0 : stretch.act;
    // At the day's angle as it turns (HOR-4919), where the area is left to D2's day.
    this.lighting.enter((angle) => areaAmbient(act, stretch.area.name, this.scenery.areaLights, angle), snap);
  }

  /**
   * The terrain's state for tests and tools: the area the clock is in and the one the hero stands in, the look shown
   * around her, and how far the border into the next area has closed in (0 when there's none).
   */
  terrainState() {
    const terrain = this.terrain;
    if (!terrain) return null;
    const border = terrain.border;
    return {
      name: terrain.stretch.area.name,
      here: terrain.here.area.name,
      id: (border?.to ?? terrain.here).area.floor,
      scenery: (border?.to ?? terrain.here).area.scenery,
      close: border ? border.time / border.duration : 0,
      radius: border ? Math.round(border.edge.radius) : null,
      from: this.ground.current.area,
    };
  }

  /** Resolves once the act's opening monsters are in (Director.ready), or after TRAVEL_LOAD_LIMIT seconds at most. */
  private actReady(run: number) {
    const started = performance.now();
    return new Promise<void>((resolve) => {
      const poll = () => {
        if (run !== this.runId || !this.actHeld() || performance.now() - started > TRAVEL_LOAD_LIMIT * 1000) resolve();
        else setTimeout(poll, 100);
      };
      poll();
    });
  }

  /**
   * Between acts, the fallen act's gems, gold and chests come along (pickups.ts sweepFloor), the chests to open once the
   * next act is in; its gear stays behind (HOR-1238). Out of an act it cleared, its keys, organs and essences still lying
   * there are picked up first, as its gold is taken (HOR-6887, pickups.ts takeEndLoot).
   */
  private sweepFloor(sideTrip = false) {
    if (!sideTrip && this.clearing) takeEndLoot(this.world);
    const { xp, chests, boonChests } = sweepFloor(this.world, sideTrip);
    this.pendingChests.push(...chests);
    this.boonChests(boonChests);
    compact(this.world.pickups);
    this.gainXp(xp);
  }

  /**
   * Kicks open the barrel or urn the hero walks into (kick.ts), playing her D2 kick (KK) over the run like a cast; a
   * wereform without one swings at it (A1). Skills fire on their cooldowns all the while; only their animation waits.
   * One of the scenery's containers (HOR-1117) she kicks in stride, facing on her way.
   */
  private kick(dt: number) {
    const { player } = this.world;
    const form = this.playedForm();
    const { anims } = form ?? this.heroLook;
    // How long it lasts is her class's manifest's in a lockstep run (gear.ts playTimings), never the look loaded yet; and
    // whether she plays one at all (HOR-8157): a page drawing her from her composite sheets had other modes.
    const timed = form ? null : this.playTimed(player.cls);
    const look = form ?? this.heroLook;
    const mode: PlayerMode | null = playsMode(timed, look, 'KK') ? 'KK' : playsMode(timed, look, 'A1') ? 'A1' : null;
    const started = updateKick(this.world, dt, timed?.kick ?? (mode ? anims[mode]?.framesPerDirection : undefined));
    if (started && mode) player.action = this.kickAction = { mode, time: 0, duration: started.duration };
    // Facing the prop for as long as the kick is what she's playing (a whirl or a charge can take her animation over).
    const kick = currentKick(this.world);
    if (!kick || kick.target.opens !== undefined || (mode && player.action !== this.kickAction)) return;
    const d = SimMath.hypot(kick.target.x - player.x, kick.target.y - player.y);
    if (d < 1) return;
    player.facingX = (kick.target.x - player.x) / d;
    player.facingY = (kick.target.y - player.y) / d;
  }

  /**
   * Plays the hero's cast (or the skill's own) animation when a skill fires, over the run without slowing it, D2-style.
   * Standing still, casts chain back to back and face the nearest monster, like holding a skill down in D2. A cast cuts
   * a flinch (GH: combat.ts hitRecovery) short, and a flinch is no rest between casts.
   */
  private animateCast(skill: Pick<SkillDef, 'mode' | 'castOverlay'> | null, dt: number) {
    const { player } = this.world;
    const flinch = player.action?.mode === 'GH';
    if (player.action) {
      player.action.time += dt;
      if (player.action.time >= player.action.duration) {
        player.action = null;
        if (!flinch) this.castRest = 0;
      }
    }
    if (!player.action || flinch) this.castRest += dt;
    if (!skill || (player.action && !flinch) || (this.moving && this.castRest < CAST_REST_MOVING)) return;
    const mode = skill.mode ?? this.kit.modes.cast;
    // Whether she has the mode: in a lockstep run her class's manifest says (gear.ts playTimings), never the look this
    // page has loaded (HOR-8157): a page drawing her from her composite sheets (her layers refused) played other casts.
    if (!playsMode(this.playTimed(this.kit.id), this.playedForm() ?? this.heroLook, mode)) return;
    player.action = { mode, time: 0, duration: this.kit.castTime * castShare(player), cast: true };
    // D2's cast glow (skills.txt castoverlay) rises around her with the cast.
    if (skill.castOverlay) spawnMissile(this.world, skill.castOverlay, player.x, player.y, { follow: player, side: 'hero' });
    const [target] = this.moving ? [] : nearestEnemies(this.world, 1, TARGET_RANGE);
    if (target) {
      const d = SimMath.hypot(target.x - player.x, target.y - player.y) || 1;
      player.facingX = (target.x - player.x) / d;
      player.facingY = (target.y - player.y) / d;
    }
  }

  /**
   * The Druid's form as what plays reads it: none in a lockstep run (an online one and its replay), where a form is only
   * how he's drawn (HOR-3151), drawn whenever its art is in. Read from the drawn form there, his kick's length and whether
   * a cast plays an action went by whether this machine had loaded the form's art yet, and a page that had parted
   * from its replay, which loads it later (HOR-7457).
   */
  private playedForm() {
    return this.bank.lockstep ? null : this.world.player.sprite.form;
  }

  /** The restart's glow on the hero (HOR-2278), its overlay this world's, and when it last drew. */
  private glow: { world: World; overlay: RidingOverlay; at: number } | null = null;

  /**
   * A hero restarted from level 99 wears D2's full-set glow for good (HOR-2278), in the camp and in runs: states.txt
   * fullsetgeneric's overlay1, overlay.txt's aura_fanatic (AuraFanatic.dcc, 20 frames at 25 a second, additive, drawn
   * behind her), as the riding overlays draw (classes/upkeep.ts RidingOverlay), but whole under SKILL EFFECTS: it's no
   * skill's (HOR-3938: a player turned skills down and lost it). An extraction without it draws none.
   */
  private renderGlow(player: Player) {
    const now = performance.now() / 1000;
    if (!this.glow || this.glow.world !== this.world) this.glow = { world: this.world, overlay: new RidingOverlay(this.world, { fades: false }), at: now };
    const dt = Math.min(0.1, Math.max(0, now - this.glow.at));
    this.glow.at = now;
    const on = glowing(this.save, this.kit.id, this.whose) && this.deathTime === null;
    // Its art loads once, the first time she glows, and stays: no skill's art bank holds it (classes/art.ts).
    if (on && !this.world.art.missiles[GLOW_OVERLAY]) this.loadGlow();
    this.glow.overlay.update(on ? GLOW_OVERLAY : null, player.x, player.y, dt, true, GLOW_ALPHA, GLOW_SCALE);
  }

  /** The glow's art in (renderGlow), once a page; an extraction without it has none, and she glows not. */
  private glowLoading = false;
  private loadGlow() {
    if (this.glowLoading) return;
    this.glowLoading = true;
    const art = this.world.art;
    void missileManifest()
      .then((manifest) => manifest?.[GLOW_OVERLAY])
      .then((info) => (info ? takeMissile(info) : null))
      .then((anim) => {
        if (anim) art.missiles[GLOW_OVERLAY] = anim;
      })
      .catch(() => {});
  }

  private render() {
    const { player } = this.world;
    // Drawn between the last two ticks (HOR-1649): the hero where she stands at this frame's share of the tick, for
    // her sprite, the camera and whatever else the draw reads her by, then back where the simulation has her.
    const { x, y } = player;
    const shown = this.heroBefore && this.drawAlpha < 1 ? between(this.heroBefore, player, this.drawAlpha) : null;
    this.interpolation.draw(this.world.layer.children, this.drawAlpha);
    if (shown) {
      player.x = shown.x;
      player.y = shown.y;
    }
    try {
      this.draw();
    } finally {
      player.x = x;
      player.y = y;
    }
  }

  private draw() {
    const { player, kills, time, act } = this.world;
    const { width, height } = this.app.screen;

    player.sprite.position.set(player.x, player.y);
    player.sprite.zIndex = player.y;
    // The world's sounds pan and fade from where she stands (HOR-4947); the areas' ambience turns with the day (HOR-4949).
    listen(player);
    setNight(nightSounds(this.lighting.angle));
    this.renderGlow(player);
    // Poisoned green or chilled blue by monsters, as D2 tints its hero.
    player.sprite.tint = player.hurtFlash > 0 && this.deathTime === null ? 0xff6060 : (afflictionTint(this.world) ?? 0xffffff);
    this.animateHero(player);
    this.renderWings(player);

    // Camera: keep the player centred; the floor scrolls with the world. In the camp, held off its map's edge (HOR-1222);
    // where even that can't keep the view on it (a phone held upright, at the camp's east corner), the Blood Moor's own
    // floor lies past it, as D2's town lies among the Blood Moor's tiles.
    const camp = this.camp ? this.campCamera(player) : null;
    this.campSeen = camp;
    // Tristram's map (HOR-2032) holds the camera off its edge as the camp's does, its floor hiding the run's under it.
    const screen = this.screenView();
    const map = !camp && this.tristramMap ? this.tristramMap.walls.eye(player, screen.halfW, screen.halfH) : null;
    const held = camp ?? map;
    const eye = held ?? player;
    screen.eye = held ?? undefined;
    if (held) this.ground.view.visible = !held.onMap;
    this.layer.scale.set(this.scale);
    this.layer.position.set(Math.round(width / 2 - eye.x * this.scale), Math.round(height / 2 - eye.y * this.scale));
    this.labels.scale.copyFrom(this.layer.scale);
    this.labels.position.copyFrom(this.layer.position);
    // Under the death and victory screens the floor's names go: they read as rows of the run's table (HOR-2583).
    // The camp's names are there too (HOR-3538), over the shade of Hardcore's night: the camp shows them after a run.
    this.labels.visible = !this.runOver || !!this.camp;
    this.ground.render(this.layer.position, this.scale, width, height);
    this.thiefArrows.draw({ x: this.layer.position.x, y: this.layer.position.y, scale: this.scale, width, height }, this.inRun ? this.thiefChase : null);
    const wayOut = this.camp && campHintDue(this.save) && !this.swapping ? this.camp.view.waypoint : null;
    drawWaypointArrow(this.waypointArrow, { x: this.layer.position.x, y: this.layer.position.y, scale: this.scale, width, height }, wayOut, this.world.time);
    // The end's portals' names clear of the HUD's panels over the field (HOR-9240): drawing alone.
    this.clearing?.exits?.clearOf(this.hudPanels());
    // What lies far off the screen isn't drawn (HOR-286).
    cullWorld(this.world);
    this.shadows.render(this.world, this.layer);
    this.lighting.render(this.world, this.layer, this.app.renderer, width, height);
    // Where it rains or snows (weather.ts): the hero's area, or the camp, the Rogue Encampment, where D2's rains too, and
    // at Christmas it snows (HOR-9087, christmas.ts).
    const here = this.camp ? { area: 'Rogue Encampment', act: 0, christmas: christmasLook(DEBUG.christmas) } : this.inRun && this.terrain ? { area: this.terrain.here.area.name, act: this.terrain.here.act } : null;
    // By the frame's own time (HOR-7085, tick's weatherSeconds): it's only seen, so it falls smoothly at the screen's
    // rate, not a tick at a time, and stands while the world does, as it did by the run's clock.
    const passed = this.weatherSeconds;
    const { halfW, halfH } = this.screenView();
    this.weather.render({ dt: passed, place: here, eye, halfW, halfH, scale: this.scale, origin: this.layer.position, floorAt: this.camp || this.tristramMap ? null : this.floorAt });
    const clearing = this.clearing;
    this.automap.render(
      {
        world: this.world,
        shrines: this.scenery.shrines.standing,
        portals: [...(clearing?.portal ? [clearing.portal] : []), ...(clearing?.exits?.portals ?? []), ...(this.thiefChase ? [this.thiefChase.portal] : [])],
        quests: this.search?.gibbetSpot ? [this.search.gibbetSpot] : [],
        scenery: this.camp ? this.campScenery(this.camp.view) : this.tristramMap ? this.tristramScenery(this.tristramMap) : this.scenery,
        // The camp's floor is its own map's, not the Blood Moor's under it: its outline alone.
        floorAt: this.camp ? null : this.floorAt,
      },
      width,
      height,
      this.scale,
      this.inRun || !!this.camp,
    );

    const wait = clearing?.portal ? portalStep(this.world.time - clearing.at, this.world.time - clearing.portalAt, false, !this.world.terror) : null;
    const portal = wait?.kind === 'wait' ? { bar: wait.bar, to: portalTo(this.world, ACT_NUMERALS) } : null;
    // The run's difficulty beside the act, as D2's automap names it: a Terror tier's, else the difficulty's (HOR-1025).
    // A replay's says so (HOR-1333): "Terror 37 · replay".
    const terror = this.world.terror;
    const siege = this.world.siege;
    // A run of The Siege by its name (HOR-8155): its tier has rows of its own (tierRows).
    const runName = siege ? (siege.infernal ? INFERNAL_NAME : SIEGE_NAME) : terror ? (terror.replay ? replayName : tierName)(terror.tier) : DIFFICULTY_NAMES[this.difficulty];
    this.hud.update({
      cls: player.cls,
      life: player.life,
      maxLife: player.maxLife,
      // The camp's own HUD hides the run's rows; a Hardcore run gets its red tag outside the camp (QoL suite #2).
      camp: !!this.camp,
      hardcore: hardcore(),
      poisoned: playerPoisoned(this.world),
      // What monsters have left on her, the debuff row (HOR-1722).
      debuffs: this.camp ? [] : heroDebuffs(this.world.afflictions, this.world.player.damageTaken * resisted(this.world.player, 'poison', resistPenaltyOf(this.world, 'poison'), terrorCaps(this.world)), !!this.world.player.cannotBeFrozen),
      // Every good effect on her the skill strip doesn't show, the buff row (HOR-9010, HOR-8235): her timed shrine with them.
      buffs: this.camp ? [] : heroBuffs(this.world, this.scenery.shrines.active(this.world)),
      xp: this.xp,
      xpToNext: xpForLevel(this.level),
      ...this.heroMana(player),
      level: this.level,
      // A tier run's clock is the tier's own, as its end screens count it (HOR-558). Any other run's is its own, from its
      // start on her clock (World.killsFrom, HOR-4168): a run from her bank opened at her whole career's time (HOR-4011,
      // 121 minutes), and one gone on past Baal counts on from its start. It stops as the last boss falls (HOR-965).
      // The training ground's (HOR-3185) is the meter's: the time since it started, with no limit.
      time: this.world.training
        ? time - (this.world.meter?.start ?? time)
        : siege
          ? siegePlayed(siege, time)
          : this.world.terror
            ? this.difficultyTime()
          : runClock(time, this.won?.at ?? null) - (this.world.killsFrom ?? 0),
      // Beside it in a tier, its time limit, red in its last minute (tierClock.ts, HOR-3409).
      ...(this.world.terror && !this.world.training && !this.world.craft && !siege && { limit: TIER_TIME_LIMIT, late: !this.won && lastMinute(this.difficultyTime()) }),
      kills,
      banished: this.build.banished,
      // All the run has found, what was banked as the page was hidden too (HOR-322).
      gold: this.deposits.shown(this.purse.found(this.world), performance.now()),
      skills: this.build.skills.map((s) => {
        const def = SKILLS[s.id];
        const bonus = skillLevelBonus(player, def, s.id);
        const extra = bonus > 0 ? ` (+${bonus})` : '';
        // One a chest will evolve reads in gold, as the evolutions do (HOR-167).
        const ready = evolutionState(this.build, s.id)?.ready ? ' - ready to evolve' : '';
        if (def.evolved) return { text: def.name + extra + ready, rarity: 'unique' };
        return { text: `${def.name} ${s.level}${extra}${ready}`, rarity: ready ? 'unique' : 'magic' };
      }),
      passives: (Object.entries(this.build.passives) as [PassiveId, number][]).map(([id, level]) => {
        const bonus = passiveBonus(player, id);
        return { text: `${PASSIVES[id].name} ${level}${bonus > 0 ? ` (+${bonus})` : ''}`, rarity: 'rare' };
      }),
      slots: { skills: skillSlots(this.build), passives: passiveSlots(this.build) },
      // In the camp too, the hero standing there (HOR-2900): what Akara's re-draft gave back is placed there.
      statPoints: !this.camp || this.campStands() ? (this.build.unspent ?? 0) : 0,
      loadout: [
        ...this.build.skills.map((s) => {
          const def = SKILLS[s.id];
          const bonus = skillLevelBonus(player, def, s.id);
          const full = def.cooldown(s.level) * (this.world.mana ? appliedCastSpeed(this.world) : castShare(player));
          const state = evolutionState(this.build, s.id);
          const evolution = state && evolutionLine(state);
          const cooldown = Math.max(0, s.cooldown) / full;
          return { kind: 'skill' as const, id: s.id, level: s.level, bonus, cooldown, evolution, catalyst: catalystOf(this.build, s.id), rested: !!s.rested };
        }),
        ...(Object.entries(this.build.passives) as [PassiveId, number][]).map(([id, level]) => ({
          kind: 'passive' as const,
          id,
          level,
          bonus: passiveBonus(player, id),
          cooldown: 0,
          terror: !this.camp && terrorCaps(this.world),
        })),
      ],
      // What her gear casts on its own (HOR-4539): the strip's last row, in a run.
      gearCasts: this.camp ? [] : gearCasts(this.world),
      // Her own class's skills her lines give her, lit in the skill tree, the camp's too (HOR-9327).
      treeLines: treeLines(this.world),
      // And the passives her lines give her (HOR-9544), at Terror's caps in a Terror run as her own passives' hovers are.
      treePassives: treePassives(this.world).map((given) => ({ kind: 'passive' as const, ...given, cooldown: 0, terror: !this.camp && terrorCaps(this.world) })),
      monster: this.camp ? null : this.monsterBar(),
      damage: this.dpsView(),
      // The training ground's one-click bar (QoL suite #5), shown only while in the training ground.
      training: this.world.training
        ? {
            immunity: dummyImmunityLabel(this.world.training.kind),
            cycle: () => {
              const training = this.world.training;
              if (!training) return;
              setDummies(training, training.count, cycleDummyKind(training.kind), training.undying);
              this.resetMeter();
            },
            reset: () => this.resetMeter(),
          }
        : null,
      // Her mercenary's portrait (HOR-1681): the run's as he stands; in the camp, the one fighting for her class.
      merc: this.camp ? this.campMerc() : mercStatus(this.world),
      // Her summons' portraits after his (HOR-3187).
      pets: this.camp ? [] : summonsOut(this.world),
      // The top right's rows (HOR-1025): the area, then the act and the run's difficulty. The Secret Cow Level (HOR-215)
      // is no act: its bar runs out as the Cow King steps out. Nor is a Pandemonium level (HOR-6176): its name, then its tier;
      // Uber Tristram's its own, not its map's "Tristram" (HOR-6185).
      // In the camp (HOR-1129), its name alone, as D2's automap names the town; Hardcore's says "Hardcore" under it in
      // red, as D2 writes Hardcore red (HOR-3538).
      area: this.camp ? 'Rogue Encampment' : this.world.farm ? sideName(this.world) : this.world.terror?.finale ? FINALE_NAME : (this.terrain?.here.area.name ?? ACTS[act].zone),
      // The training ground (HOR-3185): its name and the tier its dummies are of.
      act: this.camp ? (hardcore() ? 'Hardcore' : '') : this.world.training ? `${TRAINING_LABEL} · ${runName}` : this.world.farm || this.world.terror?.uber || this.world.terror?.finale ? runName : `Act ${ACTS[act].numeral} · ${runName}`,
      ...(this.camp && hardcore() && { actColor: 'red' as const }),
      // A Terror tier's affixes (HOR-548), a row each under the kills.
      affixes: this.world.terror ? affixNames(this.world.terror.affixes) : [],
      // The Siege's tier, gold as it rises, and when the next comes (HOR-8155); a fast act's jump under them a while.
      ...(siege && !this.camp && { tierRows: this.siegeRows(time) }),
      // A Pit tier's fast clear still in reach (HOR-8735): "Clear by 3:30: +3 tiers", then 5:00's, then none.
      ...(!siege && !this.camp && { tierRows: this.pitRows() }),
      // The Siege's run level (HOR-8155): the thin bar under the experience bar, its kills toward the next boon cards.
      ...(siege?.boons && !this.camp && { runLevel: { ...boonBar(siege.boons), held: heldBoons(siege.boons).rows.map((r) => r.line) } }),
      // A Terror tier's wave (HOR-3067), a row under the kills.
      // Not before the run's director is made: a run's first frame can come before it (HOR-3213's report).
      wave: this.camp ? '' : waveLine(this.director?.waveState ?? null),
      // Charsi's Resurrects the run has left (HOR-2164), a row under the kills while she bought any.
      revives: this.camp || this.world.training ? '' : revivesLine(this.save, player.revives),
      // While the act's portal waits (HOR-409), the bar is its backstop's time left, filling as it opens.
      // The Cow tier's King comes at an act boss's time (HOR-551).
      // Tristram's (HOR-1634) runs out as its portal back opens.
      actProgress: this.camp || this.world.training ? 0 : portal ? 1 - portal.bar : Math.min(1, (time - this.world.actStart) / (this.world.tristram ? TRISTRAM_LENGTH : this.world.farm && !this.world.terror ? COW_KING_AT : ACT_LENGTH)),
      nextBoss: this.world.tristram ? 'The portal back' : this.world.farm ? 'The Cow King' : ACTS[act].boss.name,
      ...(portal && { portalTo: portal.to }),
      belt: this.world.belt,
      beltShut: !!this.world.terror && beltShut(this.world.terror.affixes),
      healing: healingPotion(this.world.difficulty, this.world.act),
      bought: boughtHealing(this.world.difficulty),
      manaPotion: manaPotionFor(this.world),
      skillDamage: (id) => shownDamage(player, this.build, this.build.skills.find((s) => s.id === id) ?? { id, level: 1 }),
      // And a skill her gear casts, as the gear casts it (HOR-8761): her own class's line with her learned synergies (HOR-9242).
      gearDamage: (cast) => shownGearDamage(player, cast, this.build),
      // Every skill's recharge as it casts, for its hover (HOR-3423).
      skillRecharge: (id) => shownRecharge(player, this.build.skills.find((s) => s.id === id) ?? { id, level: 1 }),
    });
  }

  /**
   * Where the camp's camera looks this frame: off the town map's edge (HOR-1222, camp.ts campEye), and gliding from where
   * it looked onto a hero just swapped in (HOR-1223), gently off and gently onto her.
   */
  private campCamera(player: Player): CampEye {
    const screen = this.screenView();
    const eye = campEye(this.camp!.view.grid, player, screen.halfW, screen.halfH);
    const glide = this.campGlide;
    if (!glide) return eye;
    const t = Math.max(0, (performance.now() - glide.start) / 1000 / SWAP_GLIDE);
    if (t >= 1) {
      this.campGlide = null;
      return eye;
    }
    const k = t * t * (3 - 2 * t);
    // Between two looks that each keep the view on the map, so does every look on the way (the room is convex).
    return { x: glide.from.x + (eye.x - glide.from.x) * k, y: glide.from.y + (eye.y - glide.from.y) * k, onMap: eye.onMap && glide.from.onMap };
  }

  /** D2's monster bar: the elite under the mouse, else the act boss, else the elite being fought (monsterBar.ts). */
  private monsterBar() {
    const { hover } = this.input;
    const { x, y } = this.layer.position;
    const point = hover && { x: (hover.x - x) / this.scale, y: (hover.y - y) / this.scale };
    // The HUD keeps redrawing under the death and victory screens, so an ended run must say there's no bar: otherwise it
    // picks the next elite left on screen (Baal's minions round his body) and puts the bar back over the ending.
    const target = this.runOver ? null : pickMonsterBar(this.world, point, this.barTarget);
    // Lit as D2 lights the monster under the cursor, so the bar names a body on screen (HOR-804).
    lightBarTarget(this.barTarget, target);
    this.barTarget = target;
    return target && monsterBarView(this.world, target);
  }

  /** Death, else the skill animation playing, else run or idle; the hero's layers re-stack for each frame. */
  private animateHero(player: Player) {
    const { modes } = this.kit;
    // A shapeshifted hero is drawn from his form's sheets (HeroView.form), its idle standing in for modes it lacks.
    const form = this.deathTime === null ? player.sprite.form : null;
    // A HeroView made since her look was set (a run's start, the camp's) wears it from her first frame.
    player.sprite.worn = this.heroLook;
    const { anims } = form ?? this.heroLook;
    const show = (found: HeroAnim | undefined, time: number, fps: number, loop = true) => {
      const anim = found ?? form?.anims[modes.idle];
      if (!anim) return false;
      const n = anim.framesPerDirection;
      const frame = Math.floor(time * fps);
      player.sprite.show(anim, d2Direction(player.facingX, player.facingY, anim.directions), loop ? frame % n : Math.min(frame, n - 1));
      return true;
    };
    // D2's own rates (animdata.d2) for the death and the idle; the run moves on with the floor covered (player.stride).
    const death = anims[modes.death];
    if (this.deathTime !== null && death && show(death, this.deathTime, heroFps(death), false)) return;
    const { action } = player;
    const cast = action && anims[action.mode];
    if (action && cast && show(cast, action.time, cast.framesPerDirection / action.duration, false)) return;
    const run = anims[modes.run];
    const idle = anims[modes.idle];
    if (this.moving && run) show(run, player.stride, 1);
    else show(idle, player.animTime, idle ? heroFps(idle, true) : 0);
    this.heroStep(player, this.moving && run ? run.framesPerDirection : 0);
  }

  /**
   * Her footsteps (HOR-4950, footsteps.ts): two a run cycle of `frames` frames (0: she stands), her class's set on her
   * floor tile's ground, else her area's.
   */
  private heroStep(player: Player, frames: number) {
    if (!frames) return this.steps.stop();
    const volume = this.steps.tread(player.stride, frames, this.world.time);
    if (volume === null) return;
    const tx = Math.round(player.x / 160 + player.y / 80);
    const ty = Math.round(player.y / 80 - player.x / 160);
    const tile = this.camp || this.tristramMap ? null : this.ground.tileAt(tx, ty);
    const ground = groundOf(tile ? this.floorMaterials.get(tile.area)?.[tile.tile] : undefined, areaMaterial());
    // The Warlock's playtest (HOR-4429) steps light; his row stays out of the table the audio extraction bundles.
    play(stepKey(this.kit.id === 'warlock' ? 'light' : CLASS_STEPS[this.kit.id], ground), { volume });
  }

  /**
   * Experience gained, with the Experience Shrine's bonus and gear's beside it (experience.ts experienceGained), up to
   * D2's cap and cut as D2 cuts it (gainExperience).
   */
  private gainXp(amount: number) {
    const { player } = this.world;
    this.xp = gainExperience(this.level, this.xp, experienceGained(amount, this.scenery.xpMultiplier, player), (level) => {
      this.level = this.build.level = player.level = level;
      (this.build.history ??= []).push('level');
      // A respecced skill's banked levels come in as the level allows (HOR-154).
      settleBanked(this.build);
      // D2's LifePerLevel, on the maximum and the life she has alike, and gear's per-level stats (HOR-164).
      gainLevelLife(player);
      gearLevelUp(player, gearTotals(this.gearOn, this.charmsOn), level - 1);
      // Worn gear whose Required Level this one reaches comes on by itself (HOR-451), with D2's sound of the item.
      for (const item of this.refreshGear()) {
        this.hud.banner(`${trItem(item.name, item.rarity, item.base)} is active`, item.rarity);
        itemSound(item.base);
      }
      this.pendingLevelUps++;
      play('levelUp');
      // Her gear's procs on a level gained (HOR-180: Phoenix's Blaze), cast after the frame's hits.
      rollProcs(this.world, 'levelup');
    }).xp;
  }

  /** Whether an online offer roll is waiting for its server offer seed (the run stands at 'levelUp' meanwhile). */
  private offerSeedWaiting = false;

  /** Clears 'levelUp' when the waiting offer's run is gone or over: no seed will ever arrive for it. */
  private releaseOfferWait(run: OnlineRun) {
    this.offerSeedWaiting = false;
    if (this.state === 'levelUp' && (this.onlineRun !== run || !!run.over)) this.state = 'playing';
  }

  /**
   * Runs `go` with an offer seed from the server first when this is a live online run whose OnlineRun can ask for one
   * (a replay's stand-in cannot, and rolls from the act's own stream exactly as before). The run's clock stops at
   * 'pick' while the seed is on its way. A rejected ask (the server unreachable while the run is still live) is tried
   * again shortly, never falling back to an unseeded roll; only a null seed (no /ws-game client, offline) does that.
   */
  private withOfferSeed(go: (seed: number | null) => void) {
    const run = this.onlineRun as (OnlineRun & { requestOfferSeed?: () => Promise<number | null> }) | null;
    if (!run || this.replayMode || typeof run.requestOfferSeed !== 'function' || this.offerSeedWaiting) {
      if (!this.offerSeedWaiting) go(null);
      return;
    }
    this.offerSeedWaiting = true;
    this.state = 'levelUp';
    const ask = () => {
      if (this.onlineRun !== run || run.over) {
        this.releaseOfferWait(run);
        return;
      }
      void run.requestOfferSeed().then((seed) => {
        if (this.onlineRun !== run || run.over) {
          this.releaseOfferWait(run);
          return;
        }
        this.offerSeedWaiting = false;
        this.through(() => {
          if (this.onlineRun !== run || run.over) {
            this.releaseOfferWait(run);
            return;
          }
          this.state = 'playing';
          go(seed);
        });
      }, () => {
        if (this.onlineRun !== run || run.over) {
          this.releaseOfferWait(run);
          return;
        }
        // Keep the screen waiting on 'levelUp' and ask again; never roll this offer unseeded.
        setTimeout(() => ask(), 250);
      });
    };
    ask();
  }

  private offerLevelUp() {
    if (this.offerSeedWaiting) return;
    // Consume the queued pick before withOfferSeed() flushes pending turns so the batch checksum matches
    // replay (which decrements pendingLevelUps / shifts slotPicks synchronously on this tick).
    const fill = this.slotPicks.shift();
    if (!fill) this.pendingLevelUps--;
    this.withOfferSeed((seed) => this.showLevelUpOffers(seed, fill));
  }

  private showLevelUpOffers(seed: number | null, fill?: Fill) {
    // A continued run's new slots first (HOR-375): cards of new skills, then of new passives, while there's room.
    const build = this.build;
    // A saved run keeps it owed until it's taken (runHost's run(), HOR-765): CONTINUE offers it again, never twice.
    // The weapon in hand, for its mastery in place of another's (HOR-1102). Its attribute points within D2's for her
    // level (HOR-2972): a chest opened before it may have taken its room.
    const random = seed === null ? undefined : seededRandom(seed);
    const roll = () => rollLevelUp(build, this.world, fill, heldType(this.world.player), random);
    let choices = roll();
    // Nothing but attribute points on offer (HOR-389): no pause, as D2 never pauses for a level. The points bank for
    // the character screen's "+", or go by the class's split with the auto-assign option on.
    if (banksPoints(choices)) {
      bankPoints(build);
      if (autoStats()) this.autoPlace(() => autoAssign(build, this.world.player));
      return;
    }
    this.state = 'levelUp';
    const show = () => {
      // The art of the skills on offer starts loading, so it's in when one is picked.
      this.classArt.want(choices.flatMap((c) => (c.type === 'skill' || c.type === 'respec' ? [c.id] : [])));
      const views = choices.map((c) => describeChoice(c, build, this.world.player, terrorCaps(this.world)));
      this.showLevelUp(views, build, {
        pick: (i) => {
          applyChoice(build, this.world, choices[i]);
          // Hell's opening is immune to a fire first pick: a second one follows, from her other trees (HOR-420).
          if (fill === 'first' && wantsSecondPick(build, this.difficulty, random)) this.slotPicks.unshift('first');
          this.notePacing();
          this.keepClassArt();
          this.state = 'playing';
          this.cardsRest.closed();
        },
        reroll: () => {
          build.rerolls--;
          choices = roll();
          show();
        },
        skip: () => {
          build.skips--;
          this.keepClassArt();
          this.state = 'playing';
          this.cardsRest.closed();
        },
        banish: (i) => {
          build.banishes--;
          build.banished.add(choiceKey(choices[i]));
          choices = roll();
          show();
        },
      }, offerStatus(build, choices, !statPointsRoom(build, this.world)));
    };
    show();
  }

  /**
   * Spends banked stat points (HOR-389) from the character screen's "+": up to `count` on `attribute`, one a click, 5
   * with Ctrl (HOR-4931), or every one there is with Shift (Infinity); then the screen redraws with the new numbers.
   * In a run, those out of the points she carried into the act stay placed in her saved run (HOR-2679). In the camp, on
   * the hero standing there, written to her save (HOR-2900: Akara's re-draft gives her picks back as points, which only
   * a run's screen could place).
   */
  private spendStatPoints(attribute: Attribute, count: number) {
    if (!this.build.unspent) return;
    const camp = !this.inRun && this.campStands();
    if (!this.inRun && !camp) return;
    const placed = spendPoints(this.build, this.world.player, attribute, count);
    // What lends her a share of her life takes it again of the life the points gave, before the paused screen reads
    // it (HOR-6244): Battle Orders', gear's Increase Maximum Life, and in a tier run Terror's Vitality.
    if (placed) {
      keepLifeShares(this.world);
      if (this.inRun) this.keepVitality(this.world);
    }
    if (camp) this.act({ kind: 'spendPoints', cls: this.kit.id, attribute, n: placed });
    else if (placed) this.runSaver.pointsPlaced(attribute, placed);
    play('click');
    if (this.state === 'character') this.openCharacter(camp ? this.characterReturn : 'playing');
  }

  /** Whether the camp stands its class's hero as she is (layCamp, campSelf), whose points its screen places. */
  private campStands() {
    return !!this.camp && this.world?.player.cls === this.kit.id && !!campSelf(this.save, this.kit.id);
  }

  /**
   * Every banked stat point by `split` (upgrades.ts autoAssign; the class's usual one by default), as AUTO STATS
   * spends them: the balance harness's driver spends a build's by its plan's attributes (HOR-389). How many it spent.
   */
  assignStatPoints(split?: Attribute[]) {
    if (!this.build?.unspent) return 0;
    return this.command('autoStats', split) as number;
  }

  /**
   * Banked stat points spent by `spend` (AUTO STATS, upgrades.ts autoAssign): those out of the points she carried into
   * the act stay placed in her saved run, as the "+"'s do (runSave.ts autoPlaced, HOR-2988).
   */
  private autoPlace<T>(spend: () => T): T {
    const before = { ...this.build.attributes };
    const spent = spend();
    this.runSaver.autoPlaced(before);
    return spent;
  }

  /** The stat AUTO STATS puts the build's points in now (upgrades.ts damageAttribute, HOR-1175), for the harness's picks. */
  damageAttribute(): Attribute | null {
    return this.build ? damageAttribute(this.world.player, { skills: this.build.skills, passives: this.build.passives }) : null;
  }

  /** A chest's rewards apply at once and are listed over the run: nothing to choose, so it doesn't pause the game. */
  private openChest() {
    const lines = this.openNextChest();
    if (lines.length) this.hud.chestToast(lines);
  }

  /**
   * Opens the first of the run's unopened chests into the build: what it gave. With her stat points at D2's for her
   * level and no tree left to raise, its item falls at the hero's feet (HOR-1352, HOR-1487); `items` false as the run
   * leaves its last floor, whose gear stays on it (HOR-1238).
   */
  private openNextChest(items = true) {
    const actBoss = this.pendingChests.shift()!;
    // A Pit elite's chest (HOR-8179; the owner, 18 Nov): a ready skill evolved, else two potions at her feet; nothing of
    // a field chest's level-ups, gold or item, which the Pit pays only at its boss.
    if (!actBoss && pitTier(this.world)) {
      const evolved = openPitChest(this.build);
      if (!evolved) pitChest(this.world, this.world.player.x, this.world.player.y);
      this.notePacing();
      this.keepClassArt();
      this.runSaver.chestOpened();
      return evolved ?? [];
    }
    const roll: ChestRoll = (boss) => {
      const { player } = this.world;
      const item = dropItem(this.world, player.x, player.y + 8, { ...(boss ? DROPS.superUnique : DROPS.champion), source: 'chest' }, boss ? ELITE_LEVELS.unique : ELITE_LEVELS.champion);
      return { text: trItem(item.name, item.rarity, item.base), rarity: item.rarity };
    };
    let lines = openChest(this.build, this.world, actBoss, items ? roll : undefined);
    // Its stat points banked (HOR-956; within D2's for her level, HOR-1487): AUTO STATS spends them at once, as a
    // level-up's, and its line says where they went rather than "to spend" (HOR-1298).
    if (this.build.unspent && autoStats()) lines = this.autoPlace(() => autoAssignChest(this.build, this.world.player, lines));
    this.notePacing();
    this.keepClassArt();
    // One the run carried into the act: the saved run has it opened from its next checkpoint, which comes before any
    // bank of its gold (HOR-314, HOR-765).
    this.runSaver.chestOpened();
    return lines;
  }

  /** Notes when the build first fills, and at what level: the measure HOR-117 paces the run by. */
  private notePacing() {
    if (this.buildFullAt !== null || !buildComplete(this.build)) return;
    this.buildFullAt = this.world.time;
    if (import.meta.env.DEV) console.info(`[pacing] build full at ${formatTime(this.world.time)}, level ${this.level}, Act ${ACTS[this.world.act].numeral}`);
  }

  private onLifeGone() {
    const { player, enemies } = this.world;
    if (PROBE) probeDeath(this.world);
    const cause = deathCause(this.world);
    // Her gear's procs when she dies (HOR-180: Death's Chain Lightning), where she fell, before a Resurrect or the end.
    castDeathProcs(this.world, (id) => this.classArt.lentReady(id) || this.bank.lockstep);
    // Hardcore has no revives (HOR-3537): Charsi sells no Resurrect there, and the first time her life reaches 0 is her
    // death, as in D2.
    if (player.revives === 0 || this.save.mode === 'hc') return this.die();

    player.revives--;
    player.life = player.maxLife / 2;
    clearAfflictions(this.world);
    for (const e of enemies) {
      if (e.rank === 'breakable' || e.rank === 'actBoss') continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const d = SimMath.hypot(dx, dy) || 1;
      if (d >= REVIVE_CLEARANCE) continue;
      e.x = player.x + (dx / d) * REVIVE_CLEARANCE;
      e.y = player.y + (dy / d) * REVIVE_CLEARANCE;
    }
    // And their missiles in flight (HOR-5138): a volley of Gloam bolts, each more than her half life, struck her again the
    // moment she stood, spending 99 Resurrects in 6 seconds (the depth test's Fire Druid, Act III's T30).
    clearHostileMissiles(this.world);
    const lines: { text: string; rarity: Rarity; small?: boolean }[] = [{ text: 'Resurrected', rarity: 'unique' }];
    if (cause) lines.push({ text: resurrectCauseLine(cause), rarity: 'normal', small: true });
    this.hud.bannerTones(lines, { key: 'resurrect', ms: 5000, hold: true });
  }

  /**
   * The run ends in a death (HOR-964); `timeUp`, a Terror tier's time limit reached (tierClock.ts, HOR-3409), as one. In
   * Hardcore a death is for good (dieForGood), and the time limit ends the run alive, costing the tier open as here.
   */
  private die(timeUp = false) {
    if (endsForGood(this.save, { timeUp, test: this.terrorDebug })) return this.dieForGood();
    // Tools of the Trade's run (HOR-8111): the item is lost, the essences it spent with it; nothing of a tier's.
    if (this.world.craft) return this.craftLost();
    // The Siege's death ends its run (HOR-8155): no tier to lose.
    if (this.world.siege) return this.siegeDeath();
    // A Hardcore tier's time limit ends the run alive (HOR-3537): checked out as an exit (HOR-3540).
    if (hardcore()) attempt('hardcore: the check-out', () => this.hcEnd());
    this.state = 'dead';
    this.syncRunActive();
    this.deathTime = 0;
    this.world.player.action = null;
    play(`${this.kit.id}.death`);
    const { kills } = this.world;
    // The run's time on this difficulty, the clock its best time counts (HOR-509): since it went on, for a continued run.
    const time = this.difficultyTime();
    // Her bank, what a death sends her back to (HOR-2240), read before a copy playing out her run retires.
    const keptLevel = keptHero(this.save, this.kit.id, this.whose)?.run.level ?? null;
    // Dead, the run is over: there's nothing to continue (HOR-314), on a continued difficulty too (HOR-375).
    this.runSaver.ended(this.kit.id);
    // A tier run's death costs the tier open, its offers rolled anew, and a tenth of a level's experience; the best tier
    // stays (HOR-558, HOR-2240). She's banked as she fell first, so what she gained in it is hers (HOR-2607).
    const tier = this.world.terror;
    // The tier open as it began: an uber's run past UBER_TIER_CAP plays below it (HOR-6485), and the death costs that one.
    const from = terrorOf(this.save, this.kit.id)?.open;
    if (tier && !this.terrorDebug) tierLost(this.save, this.kit.id, simRandom, this.whose, takeSnapshot(this.runHost()));
    // The best time of the kind of run that ended (HOR-488), before this one counts toward it: a continued or saved
    // hero's run's is kept apart. A ?t= start sets none (recordBest), and a tier run's score is its best tier (HOR-558).
    const bestBefore = tier || DEBUG.start !== 0 ? null : bestTimeFor(this.save, this.difficulty, this.continuedAt !== null);
    const earned = this.bankGold(true, timeUp ? 'quit' : 'death');
    this.depositGold(true);
    // What killed her (HOR-963): the blow, and her last seconds' burst when it says more. None when time ran out.
    this.lastDeath = timeUp ? null : deathCause(this.world);
    if (import.meta.env.DEV && this.lastDeath) console.info(`[death] ${describeDeath(this.lastDeath)}`);
    this.showEnding(
      {
        title: timeUp ? TIME_UP_TITLE : 'You have died',
        lines: deathScreenLines({
          where: this.runPlace(this.world),
          difficulty: tier ? tierRunName(tier) : this.difficulty === 'normal' ? null : DIFFICULTY_NAMES[this.difficulty],
          time,
          level: this.level,
          kills,
          earned,
          bestBefore,
          ...(tier && { tierLine: bestTierLine(bestTier(this.save, this.kit.id)) }),
          cause: timeUp ? [TIME_UP_LINE] : this.lastDeath ? deathLines(this.lastDeath) : [],
          // What it cost her (HOR-2244): back to her bank, or a tier down; a ?terror= test run costs nothing.
          ...(!this.terrorDebug && {
            lost: deathCost(this.kit.name, keptLevel, tier ? { tier: tier.tier, open: terrorOf(this.save, this.kit.id)?.open ?? tier.tier, replay: !!tier.replay, ...(from !== undefined && { from }) } : null),
          }),
        }),
        victory: false,
        ...(tier && this.tierDeathWays()),
      },
      this.endingActions(tier ? () => this.backToTerror() : undefined),
    );
  }

  /**
   * A death in The Siege (HOR-8155): the run is over, its place on the save as the blue portal's would be. In Softcore
   * she's banked as she fell, all she picked up hers, less D2's Hell death penalty (a tenth of her level's experience,
   * as a tier death costs: terror.ts TIER_DEATH_XP); there's no tier open to lose.
   */
  private siegeDeath() {
    this.state = 'dead';
    this.syncRunActive();
    this.deathTime = 0;
    this.world.player.action = null;
    play(`${this.kit.id}.death`);
    const { kills } = this.world;
    const { place, best } = this.siegeRecord();
    if (this.whose === 'hero' && !this.offRecord) {
      const fell = takeSnapshot(this.runHost());
      fell.run.xp = Math.max(0, fell.run.xp - TIER_DEATH_XP * xpForLevel(fell.run.level));
      bankHero(this.save, fell);
    }
    this.runSaver.ended(this.kit.id);
    const earned = this.bankGold(true, 'death');
    this.depositGold(true);
    this.lastDeath = deathCause(this.world);
    if (import.meta.env.DEV && this.lastDeath) console.info(`[death] ${describeDeath(this.lastDeath)}`);
    this.showEnding(
      {
        title: 'You have died',
        lines: deathScreenLines({
          where: this.runPlace(this.world),
          difficulty: this.siegeName(),
          time: place.time,
          level: this.level,
          kills,
          earned,
          bestBefore: null,
          tierLine: siegeDeathLine(place, best),
          cause: this.lastDeath ? deathLines(this.lastDeath) : [],
          // The place has its own line just above (tierLine): this says only what the death cost (HOR-8682's review).
          lost: "Lost: 10% of a level's experience.",
        }),
        victory: false,
      },
      this.endingActions(() => this.siegeAgain()),
    );
  }

  /**
   * A Hardcore death (HOR-3537, hardcoreDeath.ts): she's dead for good, with all she wore and carried. Written first,
   * in this frame, before the death's sound, animation or screen: her grave (HOR-3539's seam), the save with her
   * buried and laid among the fallen, urgently, then the service (HOR-3540's seam). The run's unbanked gold dies with
   * her (RunGold.lost); her best time and Charsi's restock are the account's, as after any run. Then D2's "You have
   * died", what killed her and D2's Hardcore line in place of what a Softcore death costs, and one way out: the Rogue
   * Encampment (the main menu without the camp), with no TERROR, PLAY AGAIN or Charsi's.
   */
  private dieForGood() {
    this.state = 'dead';
    this.syncRunActive();
    this.deathTime = 0;
    this.world.player.action = null;
    const cls = this.kit.id;
    const { kills, act } = this.world;
    const time = this.difficultyTime();
    const tier = this.world.terror;
    const level = this.level;
    this.lastDeath = deathCause(this.world);
    const fallen = fallenOf(this.save, {
      cls,
      level,
      xp: this.xp,
      difficulty: this.difficulty,
      tier: tier?.tier ?? null,
      act,
      side: this.world.farm ? (this.world.tristram ? 'tristram' : 'cows') : null,
      time,
      by: this.lastDeath && { who: this.lastDeath.blow.who, what: this.lastDeath.blow.what },
      worn: { ...this.equippedOf(cls) },
      now: Date.now(),
    });
    const banked = this.purse.lost(this.world);
    // A run of The Siege's place goes on the board as any end's (HOR-8155). The burial below takes the class's record out
    // in the same batch (HOR-8243), so online the place rides on the end's batch in its `death` event, which the server
    // holds to the run's clock and puts on the board (HOR-8621, siegeBoard.ts siegeDeathBest) while it has one (HOR-8821).
    if (this.world.siege) {
      const { place } = this.siegeRecord();
      if (!this.offRecord) this.onlineRun?.event('death', { siege: place }, false);
    }
    this.recordBest();
    // Online (HOR-7089) the server rolls Charsi's wares as the run's last batch ends it.
    if (!this.onlineRun) restock(this.save, cls, this.difficulty, this.world.time / 60);
    this.runSaver.ended(cls);
    hardcoreDeath(this.save, fallen);
    // Online, her death goes to the server at once, with her burial: the run's last batch.
    void this.onlineRun?.finish('death');
    // The camp stands the class's next hero, undressed: her look goes with her.
    this.redress = true;
    play(`${cls}.death`);
    // Diablo's warning after her cry (the owner, 27 Oct), as his taunt follows his yell (audio.ts diabloArrives).
    diabloWarns(DEATH_WARNING_DELAY);
    if (import.meta.env.DEV && this.lastDeath) console.info(`[death] ${describeDeath(this.lastDeath)}`);
    this.showEnding(
      {
        title: 'You have died',
        lines: deathScreenLines({
          where: this.runPlace(this.world),
          difficulty: this.world.siege ? this.siegeName() : tier ? tierRunName(tier) : this.difficulty === 'normal' ? null : DIFFICULTY_NAMES[this.difficulty],
          time,
          level,
          kills,
          earned: banked,
          bestBefore: null,
          cause: this.lastDeath ? deathLines(this.lastDeath) : [],
          lost: HARDCORE_DEATH_LINE,
        }),
        victory: false,
        ways: [{ label: 'MAIN MENU', run: () => this.toMenu(), key: 'menu' }],
        hint: 'Esc: main menu',
      },
      // Without D2's front end too: every key and button leads out (the plain card has no ways of its own).
      { ...this.endingActions(), restart: () => this.toMenu(), town: () => this.toMenu() },
    );
  }

  /**
   * The run's last boss has fallen (HOR-965): Baal, or a Terror tier's. The win is the save's now, whatever comes before
   * his portal (win.ts winAtFall): the run's clock and best time stop here; Baal's difficulty is slain and the next
   * opened, or the tier cleared; the hero as she stands is kept to start what comes next; and the saved run goes, as
   * Baal's death always ended it, so a closed tab or a death before the portal keeps it all. A ?t= start or a ?terror=
   * tier changes nothing of the save's.
   */
  private bossFell(): Won {
    if (this.won) return this.won;
    this.won = winAtFall(this.save, this.winRun(), () => keptNoteDue(this.save));
    this.runSaver.ended(this.kit.id);
    // A Hardcore run's end on her life record (HOR-3540).
    if (this.hcFollows()) lifeEnd(this.save, this.kit.id, 'c');
    writeSave(this.save, true);
    // A tier's clear, for Cain's quests (HOR-1633), credited at the moment as the win is (the quests write their own).
    if (this.world.terror) this.world.quests?.tierCleared(this.world);
    return this.won;
  }

  /** The tier run's leaderboard id (HOR-5971, World.runId): its start's, or made now for one begun without. */
  private tierRunId() {
    return (this.world.runId ??= newRunId());
  }

  /**
   * The run's record as it stands now (leaderboard.ts makeRecord): an online Terror win's, for the online boards
   * (HOR-7091, onlineRecord), which touches nothing of the save: the server names the player and keeps no climb, chase
   * or name from it. Offline play sends none (HOR-7493: no leaderboard).
   */
  private runRecord(runId: string): RunRecord {
    const world = this.world;
    const tier = world.terror ?? null;
    const cls = this.kit.id;
    const { stats, numbers } = statsFrom(this.characterView(true, cls).stats);
    const record = makeRecord({
      runId,
      player: ONLINE_RECORD_PLAYER,
      name: null,
      build: BUILD_ID,
      platform: location.protocol === 'app:' ? 'desktop' : 'web',
      lang: serverLanguage(),
      endedAt: new Date().toISOString(),
      board: tier ? { kind: 'tier', tier: tier.tier } : { kind: 'difficulty', difficulty: this.difficulty },
      time: this.difficultyTime(),
      continued: this.continuedAt !== null || this.runStart === 'saved hero' || this.runStart === 'terror',
      ...(tier && { act: tier.cow ? ('cows' as const) : tier.finale ? FINALE_ACT_NAME : (tier.uber ?? world.act + 1), replay: !!tier.replay, affixes: affixNames(tier.affixes) }),
      cls,
      level: this.level,
      xp: this.xp,
      glow: glowing(this.save, cls, this.whose),
      hero: this.build,
      // The options she played with (HOR-3048), the save's for her class (skillModSave.ts).
      mods: world.player.skillMods ?? skillModsOf(this.save, cls),
      equipped: this.equippedOf(cls),
      // Her weapon set put away (HOR-5670): it counts for nothing, but the service holds its items to their rolls.
      putAway: putAway(this.save, cls),
      charms: settle(gridItems(this.save, cls, 'charms'), CHARMS).placements.map((p) => p.item),
      ranks: this.save.ranks,
      extraRanks: this.save.extraRanks,
      // The save's gold (HOR-6054): the bank and the run's not yet in it.
      gold: this.purse.carried(this.save, world),
      tomes: cainGifts(this.save, cls).attributes,
      stats,
      numbers,
      merc: this.mercForRecord(cls),
      pace: runPace(world),
      imported: !!this.save.leaderboard?.imported,
      edited: !!this.save.leaderboard?.edited,
      // A dev build's run with the local flag (runSends lets no other page's through): the production service refuses it.
      debug: this.tainted || !cleanPage(location.search, import.meta.env.DEV, navigator.webdriver === true),
    });
    return record;
  }

  /**
   * An online Terror tier win's record for the online boards (HOR-7091, the server's boardRecord.ts), sent with the
   * win's batch; none for any other run, or where it couldn't be made.
   */
  private onlineRecord(end: GameEnd): RunRecord | undefined {
    // Tools of the Trade's win (HOR-8111) places on no board: it sends none. A Terror tier's win alone: The Siege's place
    // is its depth, not a clear's record (HOR-8155).
    if (end !== 'won' || !this.onlineRun || !this.world?.terror || this.world.craft || this.world.siege) return undefined;
    return attempt("online: the win's record", () => this.runRecord(this.tierRunId()));
  }

  /**
   * Her mercenary for the run's record (HOR-2716): as his panel reads him as the boss falls, fallen or standing, with
   * Charsi's wares for him; none with none hired, or while she's below the level he joins at (he isn't in the run).
   */
  private mercForRecord(cls: ClassName): MercInput | null {
    const merc = this.mercOf(cls);
    if (!merc || !runMerc(this.world) || this.level < HIRE_LEVEL[merc.type]) return null;
    const view = this.mercViewOf(cls);
    return view && { view, ...mercCharsi(this.save) };
  }

  /** The run as Cain's quests need it (HOR-1633, quests.ts QuestRun). */
  private questHost(): QuestHost {
    const game = this;
    return {
      get save() {
        return game.save;
      },
      cls: () => game.kit.id,
      counts: () => !game.tainted,
      build: () => ({ evolutions: evolutionsHeld(game.build.skills.map((s) => s.id), game.kit.skills).size }),
      treeOf: (source) => sourceTree(source, game.kit.id, (id) => game.build.skills.some((s) => s.id === id)),
      write: () => void writeSave(game.save, true),
      completed: (id) => game.questCompleted(id),
    };
  }

  /**
   * A quest completed in a run that counts (HOR-1637, design §7): D2's quest-complete sound, one gold line with its name
   * (a notice of its own, so two at one fall both show), and the Quest Log's button flashing till the log is opened.
   * The same quest on several tiers at once (the Search for Cain on Hell is N1, M1 and H1) is one line and one sound
   * (completedKey, HOR-8027). Nothing shows while a quest is under way, and a miss says nothing.
   */
  private questCompleted(id: QuestId) {
    const key = completedKey(id);
    const at = this.world?.time ?? null;
    if (this.questChimed?.key !== key || this.questChimed.at !== at) play('quest.done');
    this.questChimed = { key, at };
    this.hud.banner(completedLine(id), 'unique', { key });
    this.hud.flashQuests(true);
  }

  /**
   * Deckard Cain talked to (HOR-1635, design §2): "Stay a while and listen" the first time a stay, his greeting after;
   * he hands over every reward he holds that fits her inventory (cainHandOver, the rest waiting with him), then opens
   * the Quest Log, where what he handed plays D2's completing.
   */
  private talkToCain() {
    const camp = this.camp;
    if (!camp) return;
    play(camp.cainSpoke ? 'cain.greeting' : 'cain.listen');
    camp.cainSpoke = true;
    this.cainHands(this.kit.id);
    this.openQuestLog();
  }

  /**
   * Cain hands `cls` what he holds for her (cainHandOver), its quests marked to play D2's completing. Online a reward is a
   * new item, which waits for the server's seed: once it's in he hands it over as offline, its sound and lines, and the
   * Quest Log, still open on "Return to Deckard Cain for your reward", opens again on what he gave (HOR-8032: the sync
   * put the reward in her inventory unsaid and the log stayed as it was, so talking to him seemed to do nothing).
   */
  private cainHands(cls: ClassName) {
    const again = () => {
      this.cainHands(cls);
      if (this.hud.questLogOpen && this.kit.id === cls) this.openQuestLog();
    };
    for (const item of this.cainHandOver(cls, again).given) if (item.quest) this.questsHanded.add(item.quest);
  }

  /**
   * L, the pad's right stick click and a tap on the clock: the HUD's damage a second, OFF, SIMPLE, DETAILED and round
   * again (HOR-2583).
   */
  private toggleDps() {
    setDpsOption(nextDpsMode());
  }

  /**
   * W, A, S or D pressed in a run while none of them moves her, the first time in this browser (HOR-5672): a line that
   * says the arrows move her and where WASD went. Built for the owner's call; taking it out is this method and its call.
   */
  private wasdNote(e: KeyboardEvent) {
    if (!TOUCH && wasdNoteDue(e)) this.hud.banner(isKey(e, 'swap') ? WASD_SWAP_NOTE : WASD_NOTE, 'normal', { key: 'wasd-note', ms: 8000 });
  }

  /**
   * W, and a click or tap on the control panel's I / II (HOR-9423, d2hud.ts HUD_TABS): one press, the same logged
   * `swap` with nothing beside it, so a replay holds either, and refused wherever W is (swapWeaponSet). Returns whether
   * she swapped.
   */
  private pressSwap(): boolean {
    return this.command('swap') === true;
  }

  /**
   * D2's weapon swap (HOR-5670): the hero puts on her other weapon set, in a run, in the camp, on her own character
   * screen, over her mercenary's panel (HOR-7876, which draws them both again), over the camp's waypoint and a camp
   * person's menu (HOR-8180) and in a trade window (HOR-5851, the stash's and a vendor's, which draw her again), never
   * while the camp swaps heroes or an online run's ticket is asked (weaponSwap.ts swapper, ticketAsked: HOR-8532). W
   * with an item in her hand is refused with D2's "I can't" (heldRefusal, HOR-8180), where it did nothing.
   * Her gear changes as for any change of gear (changeGear): her stats, skills, charges and auras are the new set's from
   * the next frame, nothing is cast on the swap, and every skill keeps its own timer (gearSkills.ts keeps them by stat).
   * A buff already cast (Battle Orders from a Call to Arms) runs out its own time, as in D2: the owner's to confirm.
   * A swap that would empty her hands is refused with a line but on her own character screen without the stash
   * (HOR-6025, swapRefused): a vendor's Inventory button opens it with the stash and its Collect beside it (`town`).
   * A click on the I or II tab or the touch toggle (`button`, HOR-7428) swaps with an item in her hand too, and beside
   * the stash to an empty set when what she holds can fill it: she's bringing a weapon from the stash to set II.
   * Returns whether she swapped.
   */
  private swapWeaponSet(button = false): boolean {
    // A leaderboard hero's screen (HOR-9007): W or a tab shows her other set, the one her run's record carries put
    // away, as her own screen would; nothing of the viewer's moves, and a run without one shows nothing new.
    const shown = this.inspecting();
    if (shown) {
      if (inspectHoldsSwap(shown.run)) this.inspectRun(shown.run, shown.back, shown.merc, shown.set === 1 ? 2 : 1);
      return false;
    }
    const held = this.save.cursor;
    const at: SwapPlace = {
      state: this.state,
      hero: this.kit.id,
      trade: this.trade?.cls ?? null,
      character: this.characterOf?.cls ?? null,
      campSwapping: this.swapping,
      holding: !!held,
      button,
      panel: !!this.camp && this.state === 'town' && !this.trade && this.hud.campPanelOpen,
      starting: this.ticketAsked,
    };
    const refused = heldRefusal(at);
    if (refused) {
      speak(refused, 'impossible');
      return false;
    }
    const cls = swapper(at);
    if (!cls) return false;
    const from = this.state === 'character' ? (this.characterReturn === 'town' ? 'stash' : 'character') : this.state === 'town' && this.trade ? 'stash' : 'world';
    if (swapRefused(this.save, cls, from, button && fillsSet(held?.item, cls))) {
      this.hud.banner(EMPTY_SET_NOTE, 'normal', { key: 'empty-set' });
      return false;
    }
    if (this.runOwns) this.changeGear(cls, () => swapWeapons(this.save, cls));
    else {
      // In the camp a save action (HOR-7599, saveActions.ts swapWeapons), the hero re-dressed as for any change of gear.
      // A tab's click says so (`button`), as it swaps with an item in her hand (HOR-7428, HOR-8180).
      const r = this.act({ kind: 'swapWeapons', cls, from, ...(button && { button: true as const }) });
      if (!r.ok) return false;
    }
    // Her own W (or tab) makes the set she wears hers: AUTO SWAP has no swap back waiting any more (HOR-9418).
    if (!this.autoSwapping) {
      if (cls === this.kit.id && this.autoSwapState) this.autoSwapState.out = null;
      setAutoSwapLeftOut(cls, false);
    }
    const worn = this.equippedOf(cls);
    const item = worn.weapon ?? worn.shield;
    if (item) itemSound(item.base);
    if (this.state === 'character') this.characterOf?.redraw();
    else if (this.state === 'town') this.showTown();
    this.syncWeaponSet();
    return true;
  }

  /**
   * What AUTO SWAP keeps between ticks (autoSwap.ts SwapState), for `autoSwapFor`'s world: a new run starts afresh, but
   * for a swap back AUTO SWAP left waiting when the last ended (HOR-9418, carriedSwapState).
   */
  private autoSwapState = freshSwapState();
  private autoSwapFor: World | null = null;
  /** Whether the swap under way is AUTO SWAP's W (autoSwapTurn), not the player's. */
  private autoSwapping = false;
  /** Set II's lasting casts by their stats (autoSwap.ts lastingSources), for the two items they were read from. */
  private autoSwapSources: { weapon?: Item; shield?: Item; sources: Record<string, string[]> } | null = null;

  /**
   * GAME OPTIONS' AUTO SWAP (HOR-6746, autoSwap.ts): her W pressed for her through the command door, as a key presses it,
   * so a run's log holds each swap where it came and its replay presses it there. Called between ticks by `tick` on the
   * player's page alone: a replay steps `update` itself and never calls it, and the option is in no log. It reads the
   * world and never changes it (gearReadyAt, gearWarcryEnds, cursedWith: read, never made), so a page with it on plays
   * as one with it off but for the swaps themselves.
   */
  private autoSwapTurn() {
    if (!autoSwap()) return;
    const world = this.world;
    const cls = this.kit.id;
    const set = activeSet(this.save, cls);
    if (this.autoSwapFor !== world) {
      this.autoSwapFor = world;
      this.autoSwapState = carriedSwapState(set, cls);
    }
    const two = weaponSet(this.save, cls, 2);
    let read = this.autoSwapSources;
    if (!read || read.weapon !== two.weapon || read.shield !== two.shield) {
      const own = this.kit.skills;
      read = this.autoSwapSources = {
        ...two,
        sources: lastingSources(
          gearTotals(two) as Record<string, number | undefined>,
          (id) => Object.hasOwn(LASTING, id),
          (id) => Object.hasOwn(own, id),
          (id) => Object.hasOwn(GEAR_PASSIVES, id),
        ),
      };
    }
    const { sources } = read;
    const ids = Object.keys(sources);
    if (!this.autoSwapState.out && !ids.length) return;
    const { player } = world;
    // A skill she holds herself, or a Barbarian's own Battle Command over the item's Battle Orders (HOR-9111), the item
    // doesn't cast; one her skill strip rests doesn't cast either.
    const holds = (id: string) => holdsSkill(world.held, id) || (id === 'battleOrders' && holdsSkill(world.held, 'battleCommand'));
    const ready = (id: string, pick: (a: number, b: number) => number, none: number) => sources[id].reduce((at, stat) => pick(at, gearReadyAt(world, stat) ?? 0), none);
    const casts = ids
      .filter((id) => !holds(id) && !player.restedGear?.includes(id))
      .map((id): CastView => ({ id, readyAt: ready(id, Math.min, Infinity), castMark: ready(id, Math.max, 0), ...readLasting(world, id) }));
    const view: SwapView = {
      time: world.time,
      free:
        this.state === 'playing' &&
        !this.camp &&
        !this.save.cursor &&
        !this.ticketAsked &&
        !this.inspecting() &&
        player.life > 0 &&
        !this.actHeld() &&
        !swapRefused(this.save, cls, 'world'),
      set,
      casts,
    };
    const wasOut = !!this.autoSwapState.out;
    const swap = nextSwap(view, this.autoSwapState);
    // Kept beside the option while a swap back waits, so a run that ends now hands it to the next (HOR-9418).
    if (wasOut !== !!this.autoSwapState.out) setAutoSwapLeftOut(cls, !!this.autoSwapState.out);
    if (!swap) return;
    this.autoSwapping = true;
    try {
      this.command('swap');
    } finally {
      this.autoSwapping = false;
    }
  }

  /**
   * GAME OPTIONS' AUTO POTION (autoPotion.ts): a potion drunk through the command door as a belt key press is, so a
   * run's log holds each `drink` where it came and its replay drinks it there. Called between ticks by `tick` on the
   * player's page alone, never in a replay. The option is in no log, and reading the world makes no state.
   */
  private autoPotionTurn() {
    const threshold = autoPotion();
    if (threshold === 0) return;
    const world = this.world;
    if (!world?.belt) return;
    if (!world.belt.columns.some((c) => c.length > 0)) return;
    const { player } = world;
    const free =
      this.state === 'playing' &&
      !this.camp &&
      !this.ticketAsked &&
      !this.inspecting() &&
      !this.actHeld() &&
      player.life > 0 &&
      !(world.terror && beltShut(world.terror.affixes));
    if (!free) return;
    const { afflictions } = world;
    const canHeal = healShare(world.terror?.affixes ?? []) * craftHealing(world) > 0;
    const manaPools: { mana: number; max: number }[] = [];
    if (world.mana && world.mana.max > 0) manaPools.push(world.mana);
    if (world.shield && world.shield.max > 0) manaPools.push(world.shield);
    const column = nextAutoPotionColumn({
      free,
      threshold,
      canHeal,
      maxLife: player.maxLife,
      life: player.life,
      manaPools,
      poisoned: afflictions.poison.left > 0 && afflictions.poison.dps > 0,
      chilled: afflictions.chill > 0 || afflictions.frozen > 0,
      columns: world.belt.columns,
    });
    if (column !== null) this.command('drink', column);
  }

  /** The HUD's I / II (the inventory's tabs, the touch screen's toggle) as the hero's weapon set stands (HOR-5670). */
  private syncWeaponSet() {
    // A leaderboard hero's tabs are her own (HOR-9007, inspectRun).
    if (this.inspecting()) return;
    const cls = this.state === 'character' && this.characterOf ? this.characterOf.cls : this.state === 'town' && this.trade?.cls ? this.trade.cls : this.kit?.id;
    if (!cls) return;
    const set = activeSet(this.save, cls);
    const two = holdsSetTwo(this.save, cls);
    const shown = `${cls}:${set}:${two}`;
    if (shown === this.weaponSetShown) return;
    this.weaponSetShown = shown;
    this.hud.weaponSet(set, two);
  }

  /** The HUD's damage a second (HOR-2583), as of the world's last whole second: its lines change once a second at most. */
  private dps: { world: World; second: number; mode: string; view: DpsView } | null = null;

  /**
   * What the HUD shows under the run's rows while SHOW DAMAGE is SIMPLE or DETAILED (dpsPanel.ts): the meter's last
   * seconds (damageMeter.ts) in all, and DETAILED by source, named (damageLines.ts), the most damage a second first.
   */
  private dpsView(): DpsView | null {
    // The training ground (HOR-3185) shows it in full whatever SHOW DAMAGE says: it's what she came for.
    const mode = this.world?.training ? 'detailed' : dpsOption();
    // Through a run, kept as it was under the level-up (which covers the HUD), but none under a menu over the run: the Esc
    // menu's or an end screen's (the owner, 23 Oct; an end screen has the run's table, frontend/damageTable.ts).
    if (mode === 'off' || !this.inRun || this.frontend?.open) return null;
    const { world } = this;
    const second = Math.floor(world.time);
    if (this.dps?.world === world && this.dps.second === second && this.dps.mode === mode) return this.dps.view;
    const lines = namedLines(meterLines(world.meter, world.time), (id) => this.build.skills.some((s) => s.id === id)).filter((line) => line.recent > 0);
    lines.sort((a, b) => b.recent - a.recent);
    const total = lines.reduce((sum, line) => sum + line.recent, 0);
    // And there, the damage a second since the meter started (its reset, a new count or kind, a change of gear).
    const average = world.training ? meterLines(world.meter, world.time).reduce((sum, line) => sum + line.dps, 0) : undefined;
    // And a kept result (HOR-9432): A, and B over as many seconds or why they can't be compared.
    const kept = this.keptResult();
    const live = kept && this.trainingWindow();
    const versus = kept && live ? compareRows(kept, compare(kept, this.measure(live), live.frozen)) : undefined;
    const view: DpsView = {
      ...(average !== undefined && { average }),
      ...(versus && { versus }),
      total,
      // The run's peak (HOR-9422): the highest this total read over a full window as a second turned; none from a
      // meter's first seconds, whose shorter window one opening hit would inflate.
      peak: meterPeak(world.meter, world.time),
      lines: mode === 'detailed' ? lines.slice(0, DPS_LINES).map((line) => ({ name: line.name, color: line.color, dps: line.recent, share: total > 0 ? line.recent / total : 0 })) : [],
    };
    this.dps = { world, second, mode, view };
    return view;
  }

  /**
   * Q, the mini panel's Quest Log and its touch button: the log, in a run or the camp; again to shut it. Over the
   * character screen or his panel it takes their place, as D2's left panels replace each other (HOR-2113).
   */
  private toggleQuestLog() {
    if (this.hud.questLogOpen) return this.hud.closeQuestLog();
    this.shutLeft();
    this.openQuestLog();
  }

  /**
   * D2's left panels replace each other (HOR-2113): the character screen or the mercenary's panel open over a run or the
   * camp is shut, for the Quest Log or the other one to open in its place. Not the town card's, nor one from a trade's
   * window, which go back there.
   */
  private shutLeft() {
    if (this.state !== 'character' || this.trade || (!this.mercOpen && this.characterReturn === 'town')) return;
    this.hud.closeCharacter();
  }

  /**
   * D2's Quest Log (HOR-1637, questLog.ts) for the hero played: in a run on its tier's tab, with its progress, holding
   * the run as the skill tree does; in the camp (Cain, Q), on the tab with a reward owed or just handed over. Not while
   * the heroes swap or another screen is up.
   */
  private openQuestLog() {
    if (!(this.state === 'playing' || this.state === 'camp') || this.swapping) return;
    const run = this.inRun ? this.world.quests : null;
    const world = this.world;
    const fresh = new Set(this.questsHanded);
    const view = questLogView(this.save, this.kit.id, {
      run: run
        ? {
            namedLeft: (id) => run.namedLeft(world, id),
            tristram: world.tristram ? world.difficulty : null,
            oneTree: (id) => run.oneTreeShareFor(world, id),
            evolutions: () => evolutionsHeld(this.build.skills.map((s) => s.id), this.kit.skills).size,
          }
        : null,
      tab: this.inRun ? tabOfRun(this.difficulty, world.terror?.tier) : null,
      fresh,
    });
    const shown = (art: Awaited<ReturnType<typeof loadQuestLogArt>>) => {
      if (!(this.state === 'playing' || this.state === 'camp') || this.world !== world) return;
      if (!this.hud.showQuestLog(view, art, { close: () => {} })) return;
      for (const id of fresh) this.questsHanded.delete(id);
    };
    const art = this.camp?.art.manifest.questLog;
    if (art) shown(art);
    else void loadQuestLogArt().then(shown);
  }

  /** What this page's runs that count for no quest would have completed (HOR-1633): the harness's records carry it. */
  get questsReported(): string[] {
    return [...questsReported()];
  }

  /** The run as win.ts needs it, its clock as the last boss fell (or now, before he has). */
  private winRun(): WinRun {
    const world = this.world;
    const tier = world.terror?.tier ?? null;
    return {
      cls: this.kit.id,
      difficulty: this.difficulty,
      time: runClock(world.time, this.won?.at ?? null),
      continuedAt: this.continuedAt,
      tier,
      replay: !!world.terror?.replay,
      // Uber Tristram's has no waves to clear fast (HOR-6643): his 30 s clear opened three tiers. It opens the next.
      ...(tier !== null && !world.terror?.finale && { tierTime: this.difficultyTime() }),
      counts: tier !== null ? !this.terrorDebug : DEBUG.start === 0,
      snapshot: () => takeSnapshot(this.runHost()),
      whose: this.whose,
    };
  }

  /**
   * Through the last boss's portal (HOR-965; any of a Terror tier's, HOR-8286), or out of the run before it (Save and
   * Exit): the portals and the smith go, the floor's gold and chests are carried off it (HOR-857/886; its gear stays,
   * HOR-1238), and the hero is kept again with what she picked up after the fall (win.ts winAtPortal). What the floor
   * gave, for his screen.
   */
  private takeLastPortal(won: Won) {
    this.clearing?.portal?.remove();
    this.clearing?.exits?.remove();
    this.leaveSmith();
    this.clearing = null;
    this.hud.noticesClearOf(null);
    const taken = gatheredParts(this.collectFloorLoot());
    winAtPortal(this.save, this.winRun(), won);
    writeSave(this.save, true);
    return taken;
  }

  /**
   * Baal is dead and the hero has walked into his portal (HOR-965): the difficulty was won as he fell (HOR-375,
   * bossFell). Like a D2 character, the class opened the next difficulty, and its time on this one was a best time as
   * he fell. Then the run's three ways on (showAfterBaal): on into the next difficulty with the whole run, Charsi's and
   * the stash between, or the end of the run. Called on its own (the smoke check, after-baal.ts), it records his fall
   * first.
   */
  private victory() {
    this.state = 'dead';
    const won = this.bossFell();
    const taken = this.takeLastPortal(won);
    if (won.kind !== 'baal') return;
    this.baalSlain = { taken, opened: won.opened, kept: won.kept, terror: won.terror };
    this.showAfterBaal();
  }

  /**
   * What Baal's death left for the screens after it: the drops taken, the difficulty it opened, and the hero it kept to
   * start the next (HOR-532), with whether her first-time notice is still to show.
   */
  private baalSlain: {
    taken: ReturnType<typeof gatheredParts>;
    opened: Difficulty | null;
    kept: { level: number; next: Difficulty; note: boolean } | null;
    /** Hell's Baal: the hero kept for the Terror tiers (HOR-558), with whether their first notice is still to show. */
    terror?: { level: number; note: boolean } | null;
  } | null = null;

  /**
   * Baal's screen (HOR-375): the run's time and what was taken, then CONTINUE TO NIGHTMARE (or Hell), CHARSI'S WARES
   * (her store, the hero's inventory and the stash, as between runs, the run held meanwhile) and END THE RUN.
   */
  private showAfterBaal() {
    const world = this.world;
    // The screen holds the ended run, as victory() left it: back from Charsi's the state was still 'town', which her
    // next opening took for the menu's and hid the HUD under 'no-run' for the rest of the run (HOR-468).
    this.state = 'dead';
    this.syncRunActive();
    // A retired copy playing out her saved run (HOR-2275) ends it here: she goes on no further.
    const next = this.whose === 'hero' ? nextDifficulty(this.difficulty) : null;
    const taken = this.baalSlain?.taken ?? null;
    // Each way through the command door (HOR-7488): logged in the act's tail, so an online run's last batch, which takes the
    // world past it, has its replay go the same way. Done unlogged, the replay stood on this screen and refused the run.
    const onward = () => this.command('afterBaal', 'onward');
    const end = () => this.command('afterBaal', 'end');
    this.afterBaal = { next, continue: onward, end };
    const nextName = next && DIFFICULTY_NAMES[next];
    // The hero Baal's death kept (HOR-532), in gold under the run's line; her notice the first time, once.
    const kept = this.baalSlain?.kept ?? null;
    // Or, in Hell, the hero kept for the Terror tiers (HOR-558), and their notice as they first open.
    const terror = this.baalSlain?.terror ?? null;
    const keptText = kept ? keptLine(this.kit.name, kept.level, kept.next) : terror ? terrorKeptLine(this.kit.name, terror.level) : '';
    const note = kept?.note ? keptNote(this.kit.name, kept.level, kept.next) : terror?.note ? terrorOpenNote(this.kit.name, terror.level) : undefined;
    if (kept) kept.note = false;
    if (terror) terror.note = false;
    // HOR-3126: the five acts' time first, then what opened, then the run.
    const lines = baalLines({ time: this.difficultyTime(), difficulty: DIFFICULTY_NAMES[this.difficulty], level: this.level, opened: keptText || null, taken });
    this.showEnding(
      {
        title: 'Baal has been slain',
        summary: summaryOf(lines),
        lines,
        ...(note && { note }),
        victory: true,
        ways: [
          ...(nextName ? [{ label: `CONTINUE TO ${nextName.toUpperCase()}`, run: onward }] : []),
          { label: "CHARSI'S WARES", run: () => this.command('afterBaal', 'town'), key: 'town' as const },
          { label: 'END THE RUN', run: end, key: 'menu' as const },
        ],
        hint: `${nextName ? `Enter: ${nextName} - ` : ''}T: Charsi's wares - Esc: end the run`,
      },
      this.endingActions(),
    );
    void world;
  }

  /**
   * Charsi's between Baal and the way on (HOR-375): what the run found so far is banked to spend, as a hidden page banks
   * it (runSave.ts RunGold), and her store, the hero's inventory and the shared stash work as between runs. Leaving her
   * brings Baal's screen back: the run hasn't ended.
   */
  private visitAfterBaal() {
    this.afterBaal = null;
    this.purse.hidden(this.save, this.world);
    this.depositGold(false);
    this.openTown({ cls: this.kit.id, upgrades: true, back: () => this.showAfterBaal(), leaveLabel: 'Back (Esc)', startOn: 'store', resurrects: true });
    this.goldArrives();
  }

  /** END THE RUN after Baal: as a run ends today, gold banked, Charsi restocked, and its summary. */
  private endAfterBaal() {
    this.afterBaal = null;
    // The act's log ends here, its tail with what was done past Baal's last tick (HOR-7988): Charsi's wares opened, each
    // rank bought, back to his screen, END THE RUN. So an online run's last batch carries them, and its replay buys them
    // too. Left open, the next run's start ended it as another run's and they were dropped: the ranks bought on the
    // device and the server and never in the replay, the hero's world parted from it, and an honest run was refused
    // (a player's, 15 Nov). As leaving by SAVE AND EXIT does (leaveRun).
    this.finishInputLog();
    const opened = this.baalSlain?.opened ?? null;
    const taken = this.baalSlain?.taken ?? null;
    this.baalSlain = null;
    const { kills, player } = this.world;
    // Won, the run is over: there's nothing to continue (HOR-314).
    this.runSaver.ended(this.kit.id);
    const earned = this.bankGold(true, 'won');
    this.depositGold(true);
    const unlock = opened ? `${DIFFICULTY_NAMES[opened]} is open to the ${kitFor(player.cls)?.name ?? player.cls}.` : null;
    // HOR-3126: the five acts' time first, what opened, the run, and where Baal's drops went, in their colours.
    const lines = baalLines({ time: this.difficultyTime(), difficulty: DIFFICULTY_NAMES[this.difficulty], level: this.level, kills, earned, opened: unlock, taken });
    this.showEnding(
      {
        title: 'Baal has been slain',
        summary: summaryOf(lines),
        lines,
        victory: true,
      },
      this.endingActions(),
    );
  }

  // ——— The Terror tiers (HOR-558, terror.ts) ———

  /** A ?terror= test run (config.ts): it changes nothing of the save's ladder and isn't saved. */
  private terrorDebug = false;

  /** The training ground (HOR-3185, trainingGround.ts) is up: no run, never saved, nothing for the ladder. */
  private training = false;

  /** Nothing of this run is saved or sent: a ?terror= or ?siege test run, or the training ground. */
  private get offRecord() {
    return this.terrorDebug || this.training || this.siegeDebug;
  }

  /** A ?siege test run (config.ts, HOR-8155): nothing of it is saved, its place and The Infernal Siege's opening neither. */
  private siegeDebug = false;

  /**
   * The campfire's TERROR, offer `index` (HOR-558): the class's kept hero for the tiers (Hell's Baal's, or her last
   * tier's) into the offer's act, its every area at the tier's monster level. The record notes the offer as played
   * (terror.ts beginTier).
   */
  async startTerror(kit: Kit, index: number) {
    if (onlineHere() && !this.onlineReady) return void this.withTicket(this.onlineAsk(kit, { kind: 'terror', offer: index } as WaypointStart), () => this.startTerror(kit, index));
    // A saved tier run it ends is banked first, as she stands (HOR-2607), then costs a tier death's; a Normal to Hell
    // run's levels go with it (HOR-7682).
    bankSavedRun(this.save, kit.id);
    const hero = keptHero(this.save, kit.id);
    // The offer as clicked (cowLevel.ts takeOffer): a farm only where the save still holds one (HOR-8155).
    // A tier run it ends rerolls her offers, online from the run's seed (HOR-7802, startRandom).
    const offer = hero ? takeOffer(this.save, kit.id, index, this.startRandom()) : null;
    this.onlineOffer = index;
    if (!hero || !offer) return this.toMenu();
    writeSave(this.save, true);
    this.terrorDebug = false;
    this.crafting = false;
    return this.startClass(kit, 'hell', tierStart(hero, offer, charsiRevives(this.save)), 'terror');
  }

  /**
   * Tools of the Trade from Charsi's menu (HOR-8111, craft.ts): a new craft opened for the class (saveActions.ts
   * craftOpen: online its seed the server's, the start going on once it's in), then the class's banked hero into the
   * River of Flame as a tier run of Terror 100, its waves the craft's (craftRun.ts). Not on the boards; free to enter.
   * Online the open is a roll: answered 'pending', its handler runs again once the server's seed is in, and that call
   * goes back through `act`, which commits the open to the page's copy with the seed (sync.ts, "A roll waits for the
   * server's seed"). HOR-8247: a handler that skipped `act` left the craft opened on the server alone, and the page
   * went back to the camp.
   */
  private startCraft(kit: Kit) {
    // Refused (HOR-8286, from a craft's "Again" portal): the camp, not the ended run.
    const stay = () => void (this.world?.craft?.won && !this.camp && this.toMenu());
    // A crafted item still waiting is never replaced (HOR-8618, craftOpen refuses 'craft:waiting'): offline, where it
    // waits only for room, it's claimed first, and the craft opens once it's in; online it waits for the server's end of
    // the run, claimed then where The Smith fell (craftEndLanded) or by Charsi's Collect in the new craft's place
    // (charsiMenu), the "Again" portal only once it's claimed.
    if (!onlineHere() && claimable(kit.id, craftRecord(this.save, kit.id)) && !this.craftCollect()) return stay();
    const result = this.act({ kind: 'craftOpen', cls: kit.id }, () => this.startCraft(kit));
    if (!result.ok) {
      if (result.error === 'pending') return;
      this.hud.banner(result.error === 'craft:waiting' ? tr(CRAFT_WAITING) : CRAFT_SHUT, 'normal', { key: 'craft-shut' });
      return stay();
    }
    bankSavedRun(this.save, kit.id);
    // A dev build's page with no banked hero (a look at the mode, its screens) starts as the tiers' test hero.
    const hero = keptHero(this.save, kit.id) ?? (import.meta.env.DEV ? freshTierHero(kit.id) : null);
    if (!hero || !craftRecord(this.save, kit.id)) return this.toMenu();
    writeSave(this.save, true);
    this.terrorDebug = false;
    this.crafting = true;
    return this.startClass(kit, 'hell', tierStart(hero, { tier: CRAFT_UNLOCK, act: CRAFT_ACT, affixes: [] }, charsiRevives(this.save)), 'terror');
  }

  /**
   * Tools of the Trade each frame of its run (HOR-8111): a wave's end opens its pick, and The Smith's fall wins the item.
   * True while it holds the run.
   */
  private updateCraft(): boolean {
    const world = this.world;
    const craft = world.craft;
    // Won, its portals wait (HOR-8286): the run's end's way, as any level's end's.
    if (!craft || craft.won) return false;
    if (smithsSlain(world)) {
      this.craftNote({ won: world.time, ...craft.found });
      this.craftWon();
      return true;
    }
    if (craft.between) {
      this.craftNote({ wave: craft.wave, tier: world.terror?.tier ?? 0, end: world.time, kills: world.kills });
      this.openCraftPick();
      return true;
    }
    if (craft.smiths && !craft.smithsAt) {
      craft.smithsAt = world.time;
      this.craftNote({ smiths: craft.smiths.length, tier: world.terror?.tier ?? 0, at: world.time });
    }
    return false;
  }

  /** A dev build's craft log (HOR-8111): what the balance harness reads of a craft run (tools/harness/job.ts). */
  private craftNote(entry: Record<string, number>) {
    if (!import.meta.env.DEV) return;
    ((globalThis as { __craftLog?: Record<string, number>[] }).__craftLog ??= []).push(entry);
  }

  /**
   * The pick a wave's end pauses the run on (HOR-8111, craftView.ts): its four cards as the save's craft deals them, its
   * buttons through the command door (commands.ts SCREEN_CALLS.craft), so a replay presses them again. A craft with its
   * picks all taken goes to the final fight.
   */
  private openCraftPick(): void {
    const world = this.world;
    const craft = world.craft!;
    const cls = this.kit.id;
    const record = craftRecord(this.save, cls);
    const state = record && craftOf(cls, record);
    if (!state || craftDone(state)) {
      craft.between = false;
      return this.director.craftFinal(world);
    }
    craft.state = state;
    this.state = 'levelUp';
    this.walkTarget = null;
    this.moving = false;
    const actions = this.logged('craft', {
      pick: (index: number): void => this.craftAct({ kind: 'pick', card: index }),
      reroll: (): void => this.craftAct({ kind: 'reroll' }),
      raise: (index: number): void => this.craftAct({ kind: 'raise', card: index }),
      leave: (): void => this.craftAct({ kind: 'leave' }),
    });
    // A dev build's harness takes its picks itself (tools/harness/job.ts: `__craftAuto`): the best tier's card, or the
    // first, and the leave after `leave` picks.
    const auto = import.meta.env.DEV ? (globalThis as { __craftAuto?: { leave?: number } }).__craftAuto : undefined;
    if (auto) {
      if (auto.leave !== undefined && state.picks.length >= auto.leave && state.picks.length > 0) return actions.leave();
      const offer = state.offer ?? [];
      const best = offer.reduce((at, card, i) => (card.tier > offer[at].tier ? i : at), 0);
      return actions.pick(best);
    }
    this.craftPicks.show(this.craftPickView(), actions, this.hud.d2Printer());
  }

  /**
   * The pick's screen as the craft stands (HOR-8682): its cards in words, a base's with its D2 box lines and its art; the
   * item so far as D2's crafted box has it, its name and base in orange, its lines in blue; the essences she holds.
   */
  private craftPickView(): CraftPickView {
    const world = this.world;
    const craft = world.craft!;
    const cls = this.kit.id;
    const state = craft.state;
    const base = craftBase(state);
    const TONES = ['normal', 'magic', 'rare', 'unique'] as const;
    const words = (key: string, tier: Tier): string[] => {
      const line = base ? lineOf(base, cls, key, !!state.before, state.edition ?? 0) : null;
      if (!line || !base) return [key];
      if (line.kind === 'socket') return [socketedText(socketsAt(eliteSockets(base), tier) ?? 0)];
      const stats = lineStats(line, tier);
      return stats ? describeStats(stats, this.level).map((l) => l.text) : [key];
    };
    // A base as D2's box shows a white one (describeItem): its damage or defense, what it needs, whose it is.
    const baseCard = (name: string): CraftCardView => {
      const parts = craftedParts(name, [], 0);
      const item: Item | null = parts && { id: `craft-base:${name}`, base: name, rarity: 'normal', name, level: 0, ...parts };
      const box = item ? describeItem(item, cls, this.level).lines.filter((line) => !line.inert) : [];
      return {
        tier: 'Base',
        tone: 'normal',
        lines: [{ text: trItem(name), color: 'white' }, ...box.map((line) => ({ text: line.text, color: line.unusable ? ('red' as const) : ('white' as const) }))],
        icon: item ? itemIcon(this.art.items, item) : null,
        handicap: null,
        raise: false,
        cost: 0,
      };
    };
    const cards: CraftCardView[] = (state.offer ?? []).map((card) =>
      card.handicap
        ? {
            tier: TIER_NAMES[card.tier],
            tone: TONES[card.tier],
            lines: words(card.line, card.tier).map((text) => ({ text, color: TONE_COLOR[TONES[card.tier]] })),
            icon: null,
            handicap: handicapText(card.handicap),
            raise: card.tier < 3,
            cost: raiseCost(card.tier),
          }
        : baseCard(card.line),
    );
    const essences = craftEssences(this.save, cls);
    const item: CraftLineView[] = base
      ? [
          { text: craftedName(base, state.seed), color: 'orange' },
          { text: trItem(base), color: 'orange' },
          ...state.picks.slice(1).flatMap((p) => words(p.line, p.tier).map((text) => ({ text, color: 'blue' as const }))),
          // What comes next (HOR-8740: the screen hid it).
          { text: craft.wave + 1 < CRAFT_PICKS ? `Next wave: Terror ${craftTier(craft.wave + 1)}` : 'Next: The Smith', color: 'grey' },
        ]
      : [];
    // The handicaps taken (HOR-8740), listed under the box, not in it: in it they read as the item's lines (HOR-8805).
    const handicaps = state.picks.flatMap((p) => (p.handicap ? [handicapText(p.handicap)] : []));
    // The lines the item's have closed, each as its Unique card says it, so none is rerolled for (HOR-8999).
    const closed = closedLines(state).flatMap((line) => words(line.key, 3));
    // As the level-up's: the wave for its title, what the pick is under it; the item on the right (HOR-8682).
    const title = `Wave ${base ? craft.wave + 1 : 1} of ${CRAFT_PICKS}`;
    const subtitle = base ? 'Pick a line for your item' : "Pick the item's base";
    return { title, subtitle, item, handicaps, closed, cards, hatred: essences.hatred, destruction: essences.destruction, reroll: true, leave: !!base };
  }

  /**
   * A step at the pick (HOR-8111): the save's craft takes it (saveActions.ts craftStep, the account object's online), then
   * the run: a reroll or a raise shows the pick again; a pick or the leave puts its handicap on and sends the next wave,
   * deeper, or the final fight once the picks are done.
   */
  private craftAct(step: CraftStep): void {
    const world = this.world;
    const craft = world.craft;
    if (!craft || this.state !== 'levelUp') return;
    const result = this.act({ kind: 'craftStep', cls: this.kit.id, step });
    if (!result.ok) return;
    const record = craftRecord(this.save, this.kit.id);
    const state = record && craftOf(this.kit.id, record);
    if (!state) return;
    craft.state = state;
    if (step.kind === 'reroll' || step.kind === 'raise') return this.openCraftPick();
    this.craftPicks.hide();
    craft.between = false;
    takeHandicaps(world);
    this.heroHandicaps();
    if (craftDone(state)) {
      this.director.craftFinal(world);
      this.craftNote({ final: world.time, tier: world.terror?.tier ?? 0, picks: state.picks.length });
    } else {
      craft.wave++;
      waveTier(world);
      this.director.nextCraftWave(world);
      this.craftNote({ wave: craft.wave, tier: world.terror?.tier ?? 0, start: world.time, kills: world.kills });
    }
    this.state = 'playing';
  }

  /** The hero-side handicaps put on her (craft.ts handicapMods): the last ones taken off, the stack's on. */
  private heroHandicaps() {
    const world = this.world;
    const craft = world.craft;
    if (!craft) return;
    const player = world.player;
    const now = handicapMods(craft.handicaps);
    if (craft.onHero.length) applyGear(player, modTotals(craft.onHero as Mod[]), -1);
    if (now.length) applyGear(player, modTotals(now), 1);
    craft.onHero = now;
  }

  /**
   * The Smith has fallen, and those a handicap brought with him (HOR-8111): the run is won, and ends here. Offline the
   * item is made at once (saveActions.ts craftClaim), said in gold; online the account object makes it once the run's
   * replay has proven it, and Charsi hands it over in the camp (craftCollect). Then the field falls and the level's
   * portals open where he fell (HOR-8286): the blue one to the camp, a red one into another craft. The run's log and its
   * online end are the fall's, as before its portals, so the way she takes is the camp's.
   */
  private craftWon() {
    const world = this.world;
    const craft = world.craft!;
    craft.won = true;
    // The smiths' essences (craftRun.ts SMITH_DROPS, by the waves played) and any a wave's end left lying come
    // into her bag as the run ends, as a tier's end takes them (pickups.ts takeEndLoot).
    takeEndLoot(world);
    // And the gear lying on his floor (HOR-8942): nothing is picked up once the run is won, so it comes with the fall too.
    takeEndGear(world);
    // Online, The Smith's fall goes to the server as a tier boss's does (the run's last): its replay holds it to the tick.
    this.onlineRun?.event('boss', { act: world.act + 1, last: true, ...(world.terror && { tier: world.terror.tier }) });
    this.runSaver.ended(this.kit.id);
    // The act's log ends at the fall, as SAVE AND EXIT ends it (leaveRun): the run's last batch is the fall's, and the
    // world that goes on under its portals is no run's.
    this.finishInputLog();
    this.bankGold(false, 'won');
    // Won (HOR-8624, craftSave.ts craftWonBy): offline the page marks it, its item claimable; online the server's end of
    // the run does, the copy becoming its save. A replay's world plays no camp: it marks nothing.
    const offline = !onlineHere() && !this.replaySeeds;
    if (offline && craftWonBy(this.save, this.kit.id)) writeSave(this.save, true);
    const claimed = offline ? this.act({ kind: 'craftClaim', cls: this.kit.id }) : null;
    const item = claimed?.ok ? claimed.done.item : undefined;
    if (item) this.hud.banner(this.craftClaimedLine(item), 'crafted', { key: 'craft-claim', ms: 8000 });
    // Offline with no room in the hero's inventory or stash, Charsi keeps it (HOR-8624: the online line said it waited for a proof).
    else if (claimed) this.hud.banner(tr(CRAFT_NO_ROOM), 'normal', { key: 'craft-claim', ms: 8000 });
    else this.hud.banner(tr(CRAFT_PROVING), 'normal', { key: 'craft-claim', ms: 8000 });
    // Where The Smith fell (the first of the smiths, craftRun.ts smithsCome).
    const fell = craft.smiths?.[0] ?? world.player;
    this.clearing = { at: world.time, x: fell.x, y: fell.y, portal: null, portalAt: 0, told: 0 };
    this.director.clear(world, fell);
  }

  /**
   * Through a portal where The Smith fell (HOR-8286): the blue one to the camp, "Again" into another craft, as Charsi's
   * menu starts one (startAt). The run ended as he fell (craftWon).
   */
  private leaveCraft(way: ExitWay) {
    play('portal.enter');
    this.state = 'dead';
    this.clearing?.exits?.remove();
    this.clearing = null;
    this.hud.noticesClearOf(null);
    this.follow(() => (way === 'again' ? this.startAt(this.kit, { kind: 'craft' }) : this.toMenu()));
  }

  /**
   * Charsi hands over a crafted item (HOR-8111): online the account object's once its run is proven, offline one that had
   * no room as The Smith fell. Whether the hero has it now.
   */
  private craftCollect(): boolean {
    // Online the item's id draws, so the claim waits for the server's seed ('pending'): this again once it's in, to say
    // what she got (HOR-8759: with no handler the sync committed it and nothing was said); one the server refuses is
    // said by the online reset (onlineHooks, craftCollectRefused).
    const result = this.act({ kind: 'craftClaim', cls: this.kit.id }, () => void this.craftCollect());
    this.craftCollecting = !result.ok && result.error === 'pending';
    if (result.ok && result.done.item) {
      this.hud.banner(this.craftClaimedLine(result.done.item), 'crafted', { key: 'craft-claim' });
      this.craftAgainOpens();
    } else if (!result.ok && result.error === 'craft:unproven') this.hud.banner(tr(CRAFT_REFUSED), 'normal', { key: 'craft-claim' });
    else if (!result.ok && result.error === 'room') this.hud.banner(tr('No room for it'), 'normal', { key: 'craft-claim' });
    else if (!result.ok && result.error === 'craft:refused') {
      // Its run refused by its replay (HOR-8618's follow-up): said, and marked on the record, the server's and the copy's
      // alike, so it waits no more and Tools of the Trade opens again (charsiMenu).
      this.hud.banner(tr(CRAFT_REFUSED), 'normal', { key: 'craft-claim' });
      if (claimable(this.kit.id, craftRecord(this.save, this.kit.id))) this.act({ kind: 'craftRefused', cls: this.kit.id });
    }
    return result.ok && !!result.done.item;
  }

  /**
   * What a claimed crafted item's banner says: that it's hers, or where in the stash it went where her inventory had no
   * room (HOR-9199, a Korean player's "the item disappeared"), in the words an item put back says it (putBackLine).
   */
  private craftClaimedLine(item: Item): string {
    const name = trItem(item.name, item.rarity, item.base);
    const tab = craftStashTab(this.save, this.kit.id, item.id);
    return tab ? putBackLine(name, tab) : `${name} ${tr('is yours')}`;
  }

  /**
   * Online, the server has the won craft run's end (HOR-9025, the owner's 3 Dec: "ok but with portals?"): the copy is its
   * save (run.ts finished, sync.ts replace 'run'), the record won by its end. Where the hero still stands where The Smith
   * fell, the item is claimed as Charsi's Collect claims it, the server's to take now (account.ts craftProven: a won craft
   * run, its proof proven or still to come, HOR-8811), and once it's hers offline's "Craft Again" opens (craftAgainOpens).
   * Not while the run is on (a copy put back mid-run, run.ts adopt), nor once she has left the fall.
   */
  private craftEndLanded() {
    if (this.onlineRun || this.camp || !this.clearing || !this.world?.craft?.won) return;
    if (claimable(this.kit.id, craftRecord(this.save, this.kit.id))) this.craftCollect();
  }

  /**
   * The crafted item is the hero's while she stands where The Smith fell (HOR-9025, online once the run's end landed):
   * the portals open with "Craft Again" (exitReds). Not open yet, they will with it; open without it, they open again.
   */
  private craftAgainOpens() {
    const clearing = this.clearing;
    if (!clearing?.exits || !this.world?.craft?.won || clearing.ways?.includes('again')) return;
    this.disarmExit();
    clearing.exits.remove();
    clearing.exits = null;
    this.openExits();
  }

  /** Online, a Collect waiting for the server's answer (craftCollect, HOR-8759). */
  private craftCollecting = false;

  /**
   * Online, the server's answer to a Collect that waited (HOR-8759): refused, the copy made the server's again (sync.ts
   * replace, `why` the refusal). Said as offline's refusal is; one refused with its run marked so (craftRefused), so the
   * class may craft again, as craftCollect marks it where the page itself heard 'craft:refused'.
   */
  private craftCollectRefused(why: string) {
    this.craftCollecting = false;
    this.hud.banner(tr(why === 'room' ? 'No room for it' : CRAFT_REFUSED), 'normal', { key: 'craft-claim' });
    if (why === 'craft:refused' && claimable(this.kit.id, craftRecord(this.save, this.kit.id))) this.act({ kind: 'craftRefused', cls: this.kit.id });
  }

  /** A death in Tools of the Trade's run (HOR-8111): the item lost, and the essences it spent; in Hardcore die() took her for good. */
  private craftLost() {
    this.craftNote({ lost: this.world.time, ...this.world.craft?.found });
    this.state = 'dead';
    this.deathTime = 0;
    this.world.player.action = null;
    play(`${this.kit.id}.death`);
    this.runSaver.ended(this.kit.id);
    this.bankGold(false, 'death');
    this.lastDeath = deathCause(this.world);
    this.showEnding(
      {
        title: 'You have died',
        lines: [{ text: tr(CRAFT_LOST_LINE), color: 'red' }, ...(this.lastDeath ? deathLines(this.lastDeath) : []).map((text) => ({ text, color: 'white' as const }))],
        victory: false,
        ways: [{ label: 'Back to the camp', key: 'menu', run: () => this.toMenu() }],
        // Its one way's keys, not the usual three's (HOR-8682's review).
        hint: 'Enter or Esc: back to the camp',
      },
      this.endingActions(() => this.toMenu()),
    );
  }

  /**
   * What a start rolls before its run's world is seeded (HOR-7802, terror.ts startRoll): online a stream of the ticket's
   * run seed, which the run's replay has too (its stand-in run's), so both roll the same; offline the generator.
   */
  private startRandom(): () => number {
    const seed = this.onlineRun?.ticket.seed;
    return seed === undefined ? simRandom : startRoll(seed);
  }

  /**
   * The waypoint's replay row (HOR-1333): the class's hero from her bank into a replay of her cleared tier `tier`, an
   * act and affixes rolled for it (terror.ts beginReplay), its monster level, drops and experience the tier's. It
   * moves nothing of the climb.
   */
  async startReplay(kit: Kit, tier: number) {
    if (onlineHere() && !this.onlineReady) return void this.withTicket({ cls: kit.id, kind: 'replay', difficulty: 'hell', tier }, () => this.startReplay(kit, tier));
    bankSavedRun(this.save, kit.id);
    const hero = keptHero(this.save, kit.id);
    // Online its act and affixes are the run's seed's (HOR-7802, startRandom), so its replay rolls the same.
    const replay = hero ? beginReplay(this.save, kit.id, tier, this.startRandom()) : null;
    if (!hero || !replay) return this.toMenu();
    writeSave(this.save, true);
    this.terrorDebug = false;
    this.crafting = false;
    return this.startClass(kit, 'hell', tierStart(hero, replay, charsiRevives(this.save)), 'terror');
  }

  /**
   * ?terror=N (config.ts): tier N at once, as the class's hero for the tiers if it has one, else Hell's, else a new one,
   * with ?affixes='s affixes, else the tier's rolled (by the harness's seed, seed.ts).
   */
  private startDebugTier(kit: Kit, tier: number) {
    const hero = keptHero(this.save, kit.id) ?? freshTierHero(kit.id);
    const act = DEBUG.terrorAct ?? Math.floor(simRandom() * ACTS.length);
    this.terrorDebug = true;
    this.crafting = false;
    this.debugAffixes = DEBUG.affixes ? namedAffixes(DEBUG.affixes) : rollAffixes(tier);
    // ?farm: the Cow tier (HOR-551); ?uber=: a Pandemonium level (HOR-6176), or Uber Tristram's ?uber=tristram (HOR-6185).
    const offer = { tier, act, affixes: this.debugAffixes };
    const debugOffer = DEBUG.finale ? finaleOf(offer) : DEBUG.uber ? uberOf(offer, DEBUG.uber) : DEBUG.farm ? farmOf(offer) : offer;
    return this.startClass(kit, 'hell', tierStart(hero, debugOffer, charsiRevives(this.save)), 'terror');
  }

  /** A ?terror= test run's affixes (HOR-548). */
  private debugAffixes: string[] = [];

  /** The offer a tier run of `tier` plays: a replay's own (HOR-1333), else the open tier's played. */
  private tierOffer(tier: number) {
    const record = terrorOf(this.save, this.kit.id);
    const replay = !this.terrorDebug && record?.replay?.tier === tier ? record.replay : undefined;
    return { replay, offer: replay ?? (record?.playing !== undefined ? record.offers[record.playing] : undefined) };
  }

  /** Whether a tier run of `tier` is Uber Tristram's (HOR-6185), as enterTier will make it. */
  private tierIsFinale(tier: number) {
    return !this.training && (this.terrorDebug ? !!DEBUG.finale : !!this.tierOffer(tier).offer?.finale);
  }

  /** The art scale the next world is made at (newWorld): resumeRun's for the tier run it puts back (HOR-6842). */
  private nextArtScale = 1;

  /**
   * The run is a tier run of `tier` (HOR-558): every area at its monster level, what drops there rolling at it, as the
   * Cow Level's farm sets its own (Director.enterFarm), and its affixes (HOR-548): a test run's, else its offer's as the
   * record keeps it while it's played. Set as a tier run is put back, before it travels into its act.
   */
  private enterTier(tier: number) {
    const world = this.world;
    const { replay, offer } = this.tierOffer(tier);
    // The training ground (HOR-3185): the open tier's monsters, with none of an offer's affixes.
    if (this.training) world.terror = tierRun(tier, [], false, false);
    else world.terror = tierRun(tier, this.terrorDebug ? this.debugAffixes : (offer?.affixes ?? []), this.terrorDebug ? DEBUG.farm : !!offer?.cow, !!replay, this.terrorDebug ? (DEBUG.uber ?? undefined) : offer?.uber, this.terrorDebug ? DEBUG.finale : !!offer?.finale);
    world.itemLevel = tierItemLevel(world.terror.level);
    // Uber Tristram's art at half size on a phone (monsterBank.ts artScale, HOR-6842): set as the world was made
    // (resumeRun), so what the reset asked for came at it too.
    this.bank.scale = artScale(!!world.terror.finale);
    // And the class's summons and forms with it: Wolfhowl's werewolf and wolves on a Barbarian (HOR-8264).
    this.classArt.setScale(this.bank.scale, world);
    // Its leaderboard id from its start (HOR-5971): its checkpoints and its clear carry it. A resumed run's is put back
    // after this (resume.ts restoreRun); a new tier never keeps the last one's.
    world.runId = newRunId();
    this.nextCheck = null;
    // A Pandemonium level's run spends the key set that opened it on the chase ledger (HOR-6176), once an id: a resumed
    // run's are on it already.
    if (!this.terrorDebug && !this.training && offer?.uber && offer.keys) {
      offer.keys.forEach((id, i) => chaseSpent(this.save, id, KEY_CODES[i], world.runId!));
      writeSave(this.save);
    }
    // So does Uber Tristram's its organ set (HOR-6185).
    if (!this.terrorDebug && !this.training && offer?.finale && offer.organs) {
      offer.organs.forEach((id, i) => chaseSpent(this.save, id, ORGAN_CODES[i], world.runId!));
      writeSave(this.save);
    }
    delete world.finaleAt;
    delete world.primes;
    // Tools of the Trade's run (HOR-8111): its craft as the save's record stands (craftSave.ts), its first wave at the
    // tier's own strength, nothing of an offer's.
    delete world.craft;
    const record = this.crafting && !this.training ? craftRecord(this.save, this.kit.id) : null;
    const state = record && craftOf(this.kit.id, record);
    if (state) {
      world.terror = tierRun(CRAFT_UNLOCK);
      world.craft = craftWorld(state, world.player);
      takeHandicaps(world);
      waveTier(world);
      return;
    }
    // The Diablo Clone a Stone of Jordan called for her (HOR-406, clone.ts), in place of the tier's first super unique.
    const call = this.training ? null : (cloneFor(this.save, this.kit.id) ?? (import.meta.env.DEV && DEBUG.clone ? { soj: '' } : null));
    if (call) world.clone = { soj: call.soj };
    else delete world.clone;
  }

  // ——— The Siege (HOR-8155, siege/siege.ts) ———

  /**
   * The waypoint's The Siege, or The Infernal Siege (`infernal`, once its hero has cleared Terror 300, HOR-8728): the
   * class's hero from her bank, as a tier's start takes her (her gear, mercenary and Charsi's ranks), into Act I of Hell
   * at Terror 1, The Infernal Siege's at SIEGE_PACE.infernalTier (300), its clock running from her first step. A saved run it ends is banked first
   * as any start's, and a saved tier run's end costs a tier death's (startClass).
   */
  /** ?siege (config.ts): a run of The Siege at once, as the class's kept hero, else a level-1 one; never saved. */
  private startDebugSiege(kit: Kit, infernal: boolean) {
    const hero = keptHero(this.save, kit.id) ?? freshTierHero(kit.id);
    this.terrorDebug = false;
    this.siegeDebug = true;
    return this.startClass(kit, 'hell', siegeStart(hero, infernal, charsiRevives(this.save)), 'siege');
  }

  async startSiege(kit: Kit, infernal: boolean) {
    if (onlineHere() && !this.onlineReady) return void this.withTicket(this.onlineAsk(kit, { kind: 'siege', infernal }), () => this.startSiege(kit, infernal));
    bankSavedRun(this.save, kit.id);
    const hero = keptHero(this.save, kit.id);
    if (!hero || !terrorOf(this.save, kit.id) || (infernal && !infernalOpen(this.save, kit.id))) return this.toMenu();
    writeSave(this.save, true);
    this.terrorDebug = false;
    this.siegeDebug = false;
    return this.startClass(kit, 'hell', siegeStart(hero, infernal, charsiRevives(this.save)), 'siege');
  }

  /**
   * The run is a run of The Siege (HOR-8155): its clock, and `terror` at the tier the clock stands at, with no affixes,
   * so every area, monster and drop comes at it (enemies.ts, pickups.ts read it as they're made). Set as the run is put
   * back, before it travels into its act; a resumed run keeps its leaderboard id after this (resume.ts restoreRun). Its
   * boons' charm goes on with the gear as the run settles (charmsFor, refreshGear).
   */
  private enterSiege(siege: SiegeRun) {
    const world = this.world;
    // Its run levels and boons (boons.ts): the saved run's, else new ones (a run from before them).
    world.siege = { ...siege, boons: siege.boons ? restoreBoons(siege.boons) : newBoons(this.kit.id, this.save) };
    this.siegeKillsAt = world.kills;
    this.boonsOpen = false;
    world.terror = tierRun(siegeTier(world.siege, world.time));
    world.itemLevel = tierItemLevel(world.terror.level);
    this.bank.scale = artScale(false);
    world.runId = newRunId();
    this.nextCheck = null;
    delete world.finaleAt;
    delete world.primes;
    // The Diablo Clone is Terror's (HOR-406): a Stone's call waits for a tier.
    delete world.clone;
    this.siegeRose = null;
  }

  /**
   * The run's tier as its clock stands (HOR-8155, siege.ts siegeTier), its deepest noted: what comes in from now comes at
   * it, the drops at its item level. Each tick, and as an act begins (travel). Returns the tier, 0 outside The Siege.
   */
  private syncSiege(): number {
    const world = this.world;
    const siege = world.siege;
    const terror = world.terror;
    if (!siege || !terror) return 0;
    const tier = noteDepth(siege, world.time);
    if (terror.tier !== tier) {
      terror.tier = tier;
      terror.level = tierLevel(tier);
      world.itemLevel = tierItemLevel(terror.level);
    }
    return tier;
  }

  /** The world's kills already counted into the run's boon bar (updateSiege): an act's kills come in once. */
  private siegeKillsAt = 0;
  /** Tools of the Trade's and The Infernal Siege's openness as the run began (HOR-8740): a clear that opens one says so. */
  private unlocksAt: { craft: boolean; infernal: boolean } | null = null;
  /** A Pit tier's clear line as its portals opened (openExits), for the camp's word on the way home (HOR-8735). */
  private clearLine: string | null = null;
  /** What the camp says in gold as it stands her after the blue portal (HOR-8735, layCamp): the run's result, once. */
  private arrivalNote: string | null = null;

  /**
   * A run level's hand of boons (HOR-8155, boonsRun.ts offerRunLevel), at the moment a level-up's cards would come: the
   * level-up screen, its buttons through the command door as the `boons` screen (commands.ts SCREEN_CALLS), so a
   * replay presses them at the same tick; a pick wears the boons' charm (charmsFor, refreshGear). The run waits on it
   * as on the level-up's cards ('levelUp').
   */
  private offerBoons() {
    this.withOfferSeed((seed) => this.showBoonOffers(seed));
  }

  private showBoonOffers(seed: number | null) {
    const siege = this.world.siege;
    const boons = siege?.boons;
    if (!boons) return;
    // The run's Auto-pick (HOR-8856), off as each run starts or comes back by CONTINUE: its button on the run's first
    // hand, and on every hand while it's on. The HUD presses the card; only the press is logged.
    if (this.autoPickRun !== siege) {
      this.autoPickRun = siege;
      this.autoPick = false;
      this.boonHands = 0;
    }
    const first = this.boonHands === 0;
    const random = seed === null ? undefined : seededRandom(seed);
    const shown = offerRunLevel(boons, {
      player: this.world.player,
      kit: this.kit,
      // A caster is dealt no weapon skill (HOR-8766): her main damage skill read from her build as the hand is dealt.
      weapon: weaponHero(this.build.skills),
      auto: {
        on: () => this.autoPick,
        set: (on) => void (this.autoPick = on),
        shown: () => first || this.autoPick,
        main: mainElement(this.build.skills),
      },
      showCards: (views, counts, actions) => {
        this.state = 'levelUp';
        this.boonsOpen = true;
        const logged = this.logged('boons', actions);
        // A boon chest's card is left by Done, free (HOR-8746): logged as the screen's skip, which leaves it in the replay.
        if (actions.done) logged.done = logged.skip;
        this.hud.showLevelUp(views, counts, logged);
      },
      wear: () => void this.refreshGear(),
      closed: () => {
        this.boonsOpen = false;
        this.state = 'playing';
        this.cardsRest.closed();
      },
    }, random);
    if (shown) this.boonHands++;
  }

  /** The run The Siege's Auto-pick was last set for (HOR-8856): another run's starts it off. */
  private autoPickRun: SiegeRun | null | undefined = null;
  /** Whether The Siege's Auto-pick takes this run's boon cards (HOR-8856). */
  private autoPick = false;
  /** The boon hands this run has shown since it started or came back (HOR-8856): the first shows the Auto-pick button. */
  private boonHands = 0;

  /** `n` of The Siege's golden boon chests opened (HOR-8746): a boon card owed for each. */
  private boonChests(n: number) {
    const boons = this.world.siege?.boons;
    for (let i = 0; boons && i < n; i++) boonChestFound(boons);
  }

  /** A hand of boons is on the level-up screen (offerBoons): no level-up of hers, so a saved run owes none for it. */
  private boonsOpen = false;

  /**
   * When the run's tier last rose and by how much a fast act moved it (world time; for the HUD's gold flash alone,
   * HOR-8155): nothing that plays reads it.
   */
  private siegeRose: { at: number; tiers?: number } | null = null;

  /**
   * Each tick of a run of The Siege (HOR-8155): its tier climbs with its clock, the HUD's row flashing gold as it does,
   * its kills fill the boons' bar, and the gate falls on a field full for a minute.
   */
  private updateSiege() {
    const world = this.world;
    const siege = world.siege;
    if (!siege) return;
    const before = world.terror?.tier ?? 0;
    const tier = this.syncSiege();
    // Each kill into the run's bar (boons.ts boonKills): a run level owes a hand of boon cards (offerBoons).
    if (siege.boons && world.kills > this.siegeKillsAt) boonKills(siege.boons, world.kills - this.siegeKillsAt);
    this.siegeKillsAt = world.kills;
    if (before && tier > before && !this.siegeRose?.tiers) this.siegeRose = { at: world.time };
    if (this.siegeRose?.tiers && world.time - this.siegeRose.at > SIEGE_JUMP_SHOWN) this.siegeRose = null;
    // The gate falls (the endgame economy, decided 17 Nov): the waves' field at its cap SIEGE_RULES.gateFalls seconds in
    // a row ends the run alive, everything carried kept, as the blue portal does: the horde broke through.
    if (this.director.fieldFull >= SIEGE_RULES.gateFalls && this.state === 'playing' && !this.clearing) this.siegeExit(true);
  }

  /**
   * An act boss of The Siege has fallen (HOR-8155): one act more, a fast act's jump on the clock ("+6 tiers" in gold),
   * and the three red portals rolled from the run's generator (online the act's stream, so the replay rolls the same),
   * Wirt's Leg turning one into the Moo Moo Farm (HOR-8702: a random one). They open with the blue one once the boss's beat is over. The run
   * is saved past him at once (HOR-8617, runSave.ts actWon), into the act of his first door with no treat (siege.ts
   * continueDoor), its clock where his fall stopped it: saved only as the next act began, SAVE AND EXIT or a closed tab
   * at his portals brought him back on CONTINUE at the same clock, his keys and drops farmed for ever at a fixed tier.
   * A door taken saves the act it leads into as it begins, as ever; the blue portal ends the run.
   */
  private siegeActDone() {
    const world = this.world;
    const siege = world.siege;
    const clearing = this.clearing;
    if (!siege || !clearing) return;
    const actSeconds = world.time - (siege.actAt ?? world.actStart);
    const { jump, tiers } = siegeActCleared(siege, actSeconds, world.time);
    this.syncSiege();
    if (jump && tiers > 0) {
      this.siegeRose = { at: world.time, tiers };
      // With its reason (HOR-8735): "Act cleared in 1:48, under 1:55: +2 min, +56 tiers".
      this.hud.banner(jumpBanner(actSeconds, jump, tiers), 'unique', { key: 'siege-jump', ms: 6000 });
    }
    const doors = rollDoors(simRandom, carriesLeg(this.save, this.kit.id));
    clearing.siege = doors;
    if (!this.offRecord) attempt('act won: run save', () => this.runSaver.actWon(continueDoor(doors).act + 1));
  }

  /**
   * Whether the level's end opens its portals in a row (HOR-8286, exitPortals.ts): The Siege's act bosses (HOR-8155), a
   * Pit tier's last boss (Uber Tristram's three, a Pandemonium level's uber, the Cow tier's King too) and Tools of the
   * Trade's Smith. Any other act's end keeps its one red portal.
   */
  private exitsHere() {
    const world = this.world;
    return !!world.siege || !!world.craft || (!!world.terror && !world.training && lastBoss(world));
  }

  /**
   * The beat after the level's end (HOR-8286): D2's pause while the fall plays out, then the portals by it, the blue one
   * nearest her (exitPortals.ts), the Pit's smith beside it. None takes her by a step, and none takes her at all on its
   * own: only a click, a tap or the pad's interact, the `exitPortal` command, takes one (takeExit). The Siege's clock stands
   * while the hero chooses (HOR-8616, siege.ts `held`): the fall stopped it, a red portal's act starts it again, and the
   * blue one ends the run at it. True while the smith's window holds the run.
   */
  private waitAtExits(dt: number) {
    const world = this.world;
    const clearing = this.clearing!;
    const keepClear = clearing.exits?.portals[0] ?? clearing;
    this.hud.noticesClearOf(keepClear.y < world.player.y ? 'above' : 'below');
    if (world.time - clearing.at < PORTAL_DELAY) return false;
    pullActFloor(world);
    if (!clearing.exits) this.openExits();
    if (clearing.exits && endPull()) refillEndPile(world, this.exitPileKeepOff());
    this.tendTyrael(dt);
    return this.tendSmith(dt) || this.tendChest();
  }

  /** Where an endgame level's end pile may not put a piece: off every portal's gate, and off the smith, chest and Tyrael by them. */
  private exitPileKeepOff() {
    const clearing = this.clearing!;
    const exits = clearing.exits!;
    const standing = [...(clearing.smith ? [clearing.smith] : []), ...(clearing.chest ? [clearing.chest] : []), ...(clearing.tyrael ? [clearing.tyrael] : [])];
    return offThePile(exits.gate(), [...exits.portals, ...standing]);
  }

  /**
   * The Siege's stash chest by the portals (HOR-8700): lit under the pointer, and opened as the hero comes up to it once
   * sent there (a click, a tap or the pad's interact), never by a walk past it, as D2's stash opens only on a click. True
   * when it opened.
   */
  private tendChest() {
    const chest = this.clearing?.chest;
    if (!chest) return false;
    const { hover } = this.input;
    const { x, y } = this.layer.position;
    chest.light(!!hover && onChest((hover.x - x) / this.scale - chest.x, (hover.y - y) / this.scale - chest.y));
    const { player } = this.world;
    // Called only: as SHOW ITEMS held makes a smith's walk-up (SmithWalkUp.step's `looting`).
    if (!this.clearing?.chestWalkUp?.step(player.x - chest.x, player.y - chest.y, true) || !this.walkUpTrade) return false;
    this.openSiegeStash();
    return true;
  }

  /**
   * The level's end's portals open (HOR-8286): the blue one and the mode's red ones (exitReds), a few strides from the
   * fall, away from its loot (Uber Tristram's where she came in, as its one portal stood, HOR-2032); the Pit's smith
   * beside the blue one, clear of its label (HOR-489: the tier's act's, the Cow tier's King's Charsi); the floor's gear and
   * chests pulled round her off all of them (HOR-8004).
   */
  private openExits() {
    const world = this.world;
    const clearing = this.clearing!;
    const reds = this.exitReds();
    if (!reds) return;
    const loot = this.lootAround(clearing);
    const back = this.tristramMap?.arrival;
    const at = back ? this.clearSpot({ x: back.x + PORTAL_BACK_OFF.x, y: back.y + PORTAL_BACK_OFF.y }) : this.clearSpot(portalSpot(clearing, loot, this.sight()));
    const smith = world.siege || world.craft ? null : this.portalSmith();
    // The Siege's stash chest in the smith's place (HOR-8700): Softcore's alone.
    const chest = chestAtExits(!!world.siege, hardcore());
    // Tools of the Trade's out of the River of Flame's lava pools too (HOR-8808), the hero's room past the edge so she
    // can stand at each: from the craft's seed and the spot alone, as a replay lays them.
    const craft = world.craft;
    const spot = craft ? (p: Spot) => offPools(craft, this.clearSpot(p), world.player.radius + PORTAL_ROOM) : (p: Spot) => this.clearSpot(p);
    const exits = new ExitPortalsView(world, reds.labels, at, spot, !!smith || chest);
    clearing.exits = exits;
    clearing.ways = ['home', ...reds.ways];
    clearing.rows = [undefined, ...(reds.rows ?? [])];
    clearing.portalAt = world.time;
    play('portal.open');
    if (smith && exits.smithAt) {
      const spot = this.clearSpot(exits.smithAt);
      clearing.smith = new SmithView(world, smith, spot.x, spot.y);
      clearing.walkUp = new SmithWalkUp();
      this.shadows.casters = [clearing.smith.sprite];
    }
    if (chest && exits.smithAt) {
      const spot = this.clearSpot(exits.smithAt);
      clearing.chest = new StashChestView(world, spot.x, spot.y);
      clearing.chestWalkUp = new SmithWalkUp();
      exits.keepClear(clearing.chest.label);
    }
    // With all ten Worldstone Shards, Tyrael after a Terror tier's Baal, once (HOR-3194, HOR-8944): beside the blue
    // portal, Larzuk on its other side, as by Baal's one portal. Never at The Siege's or Tools of the Trade's ends.
    if (!world.siege && !world.craft && tyraelDue(this.save, world)) {
      const at = this.clearSpot(tyraelByExits(exits.portals[0], clearing.smith ?? null, this.sight()));
      clearing.tyrael = new TyraelView(world, at.x, at.y);
      clearing.tyraelWalkUp = new SmithWalkUp();
      loadSounds((key) => key === 'quest.done');
      this.shadows.casters = [clearing.smith?.sprite, clearing.tyrael.sprite].filter((sprite) => sprite !== undefined);
    }
    this.queueEndChests(world);
    if (endPull()) pullEndPile(world, this.exitPileKeepOff());
    this.hud.banner(EXITS_LINE, 'normal', { key: 'exits', ms: 6000 });
    // A Pit tier's clear in gold, its cleared screen's first lines (endLines.ts tierClearBanner): its time, what it opened.
    const won = this.won;
    if (won?.kind === 'tier') {
      // Why it opened what it did (HOR-8735); an uber's or the finale's clear opens the next tier alone (HOR-6643).
      const line = tierClearBanner({ ...won, time: this.difficultyTime(), noJump: !!(world.terror?.uber || world.terror?.finale) });
      // What the clear opened besides (HOR-8740): unlocks happened silently.
      const was = this.unlocksAt;
      const opened = [
        ...(was && !was.craft && craftUnlocked(this.save, this.kit.id) ? [CRAFT_OPENED] : []),
        ...(was && !was.infernal && infernalOpen(this.save, this.kit.id) ? [INFERNAL_OPENED] : []),
      ];
      this.hud.bannerLines([line, ...opened], 'unique', { key: 'tier-cleared', ms: opened.length ? 12000 : 8000 });
      this.clearLine = line;
    }
  }

  /**
   * The red portals at the level's end and where each leads (HOR-8286): The Siege's three doors (rolled at the boss's
   * fall, their treats in gold, HOR-8155); the Pit's "Terror N+1" and "Replay Terror N" (tierWays.ts tierReds) where each
   * may start; Tools of the Trade's "Again" where a run may start. Null till The Siege's doors are rolled.
   */
  private exitReds(): { labels: ExitLabel[]; ways: ExitWay[]; rows?: (number | undefined)[] } | null {
    const world = this.world;
    const clearing = this.clearing!;
    if (world.siege) {
      if (!clearing.siege) return null;
      return { labels: clearing.siege.map((d) => ({ text: doorLabel(d), color: d.cow || d.thief !== undefined ? 'gold' : 'white' })), ways: clearing.siege.map(() => 'door' as const) };
    }
    // "Again" only once the item is the hero's (HOR-8618): offline it's claimed at the fall (craftWon), but with no room;
    // online once the server has the run's end (HOR-9025, craftEndLanded). A new craft over a waiting one was refused, or
    // wiped the item.
    if (world.craft) return hardcoreRunRefusal() || !craftRecord(this.save, this.kit.id)?.claimed ? { labels: [], ways: [] } : { labels: [{ text: CRAFT_AGAIN, color: 'white' }], ways: ['again'] };
    const won = this.won;
    if (won?.kind !== 'tier') return { labels: [], ways: [] };
    // A "Terror N+1" for each plain offer (HOR-9240), each naming the act it starts (HOR-8740): "Terror 104 · Act III".
    const record = terrorOf(this.save, this.kit.id);
    const shown = record && !this.terrorDebug ? offersShown(this.save, this.kit.id, record) : [];
    const next = this.nextRows().map((row) => ({ row, act: shown.find((s) => s.row === row)?.offer.act }));
    const reds = tierReds({ tier: won.tier, open: won.open, ...(won.replay && { replay: true as const }) }, this.replayShown(won.tier), next);
    return { labels: reds.map((red) => ({ text: red.label, color: 'white' })), ways: reds.map((red) => red.way), rows: reds.map((red) => red.row) };
  }

  /**
   * A press on a portal at the level's end, between ticks (HOR-8155, HOR-8286): the `exitPortal` command, logged, so the
   * replay takes the same one. Only this page's own press: a replay presses the log's. True when it took the press.
   */
  private pressExit(intent: Intent): boolean {
    const exits = this.clearing?.exits;
    const at = intent.press;
    // The button that armed a portal still down (HOR-8967, HOR-9260): its hold is that press's, no walk. Played on the
    // PC at a Terror tier's end, the turns after the arming press walked the hero to the gate with the camera, and a
    // second click where the first was landed past it: the portal let go, and the hero walked off past it.
    if (this.armingHeld) {
      if (exits && !at && intent.hold) {
        delete intent.hold;
        return false;
      }
      this.armingHeld = false;
    }
    if (!exits || !at || this.state !== 'playing') return false;
    // Loot under the press is the loot's, as D2's click takes what lies under the cursor (HOR-8738, a player on the beta: a
    // click on an item by a portal took the portal): the turn walks to it and picks it up. Not gear HIDE AND SELL leaves
    // undrawn (HOR-8967): lying where it fell, on a portal's gate, it took the presses there, and only one on the portal's
    // label went through.
    const hit = intent.hit ?? this.pressHit(at, !!intent.touch);
    const index = exits.under(at.x, at.y, !!intent.touch);
    if ('item' in hit && !(index >= 0 && undrawn(this.world.pickups[hit.item]))) return this.disarmExit(), false;
    if (index < 0) return this.disarmExit(), false;
    // A first press arms the portal, "Click again to enter" over its label; a second on it within EXIT_CONFIRM_MS goes
    // through (HOR-8738, a player's ask). Only this page's: the arming is no command, and the turn plays without the press,
    // so the hero doesn't walk off to it. The pad's interact, a deliberate press, takes the nearest at once.
    const armed = this.exitArmed;
    if (!armed || armed.index !== index || performance.now() - armed.at > EXIT_CONFIRM_MS) {
      this.exitArmed = { index, at: performance.now() };
      exits.arm(index, intent.touch ? EXIT_CONFIRM_TAP : EXIT_CONFIRM_CLICK);
      delete intent.press;
      delete intent.hold;
      this.armingHeld = true;
      delete intent.touch;
      return false;
    }
    this.disarmExit();
    // The turn isn't played: a view it carried is said again by the next (sampleIntent).
    if (intent.view) this.sentView = null;
    this.command('exitPortal', index);
    return true;
  }

  /**
   * The HUD's panels over the field's top in world units, as the camera stands (HOR-9240, exitPortals.ts clearOf): the
   * page's boxes read a few times a second, not every frame, so the frame never waits on the page's layout.
   */
  private hudPanels(): Box[] {
    const now = performance.now();
    if (!this.panelsRead || now - this.panelsRead.at > PANELS_EVERY_MS) {
      const canvas = this.app.canvas.getBoundingClientRect();
      this.panelsRead = { at: now, canvas, panels: this.hud.topPanels() };
    }
    const { canvas, panels } = this.panelsRead;
    const k = canvas.width / this.app.screen.width || 1;
    const { x, y } = this.layer.position;
    const wx = (cx: number) => ((cx - canvas.left) / k - x) / this.scale;
    const wy = (cy: number) => ((cy - canvas.top) / k - y) / this.scale;
    return panels.map((p) => ({ left: wx(p.left), right: wx(p.right), top: wy(p.top), bottom: wy(p.bottom) }));
  }

  /** The page's HUD panels and canvas as last read (hudPanels), on this page's clock. */
  private panelsRead: { at: number; canvas: DOMRect; panels: Box[] } | null = null;

  /** The portal a first press armed (pressExit, HOR-8738): its index and when, on this page's clock. */
  private exitArmed: { index: number; at: number } | null = null;

  /** The press that armed a portal is still down (pressExit, HOR-8967): its hold walks the hero nowhere till it's let go. */
  private armingHeld = false;

  /** The armed portal let go: its "Click again to enter" off. */
  private disarmExit() {
    this.exitArmed = null;
    this.clearing?.exits?.arm(null, '');
  }

  /**
   * A tool's hold on where a portal at the level's end leads (tools/harness/driver.ts, onlinePlay.ts): the run ends
   * through it as ever, and the tool starts what comes next itself (`heldWay` runs the portal's own way when it wants it).
   */
  holdExitWay = false;
  heldWay: (() => void) | null = null;

  /**
   * Through a portal at the level's end (HOR-8286, the `exitPortal` command; The Siege's `siegeDoor` before it, HOR-8155):
   * 0 the blue Town Portal home, 1-4 a red one (a Pit tier's three offers and its replay, TIER_REDS). Nothing where no
   * portal stands. A Pit tier's end and Tools of the Trade's
   * end the run the same way whichever she takes, so a replay ends it at the same tick even where its page would show
   * fewer red ones (its replay row's facts are the page's).
   */
  private takeExit(index: unknown) {
    const world = this.world;
    const clearing = this.clearing;
    const ways = clearing?.ways;
    if (!world || !clearing?.exits || !ways || this.state !== 'playing' || !Number.isInteger(index) || (index as number) < 0) return;
    const i = index as number;
    // A portal that ends the run (The Siege's blue one, any of a Pit tier's) takes the floor's gold and chests as it ends
    // it: the act's log ends here first, as SAVE AND EXIT's does after its `leave` (leaveRun), so its tail holds this
    // press when the end goes (its checksum and its save) and the replay takes the floor too (HOR-8345). Left open till
    // the way ran (the camp, the next run's start, or a tool's held way), the press never reached the replay, and every
    // honest run through the blue portal or "Terror N+1" was refused for the gold it claimed. A Siege door's travel ends
    // the log itself; The Smith's fall ended the craft's (craftWon).
    if (world.siege) {
      if (i >= ways.length) return;
      if (i > 0) return this.siegeDoor(i - 1);
      this.finishInputLog();
      return this.siegeExit();
    }
    if (i > TIER_REDS) return;
    const way = ways[i] ?? 'home';
    if (world.craft) return this.leaveCraft(way);
    this.finishInputLog();
    this.leaveTier(way, clearing.rows?.[i]);
  }

  /** Where a held way went (holdExitWay), for the tool to take or leave. */
  private follow(way: () => void) {
    if (this.holdExitWay) this.heldWay = way;
    else way();
  }

  /**
   * Through a Siege red portal (HOR-8155): into its act at the tier the clock stands at, its treasure thief with it where
   * its label said, the Moo Moo Farm's where Wirt's Leg turned it (the leg used up as it's taken).
   */
  private siegeDoor(index: number) {
    const world = this.world;
    const door = this.clearing?.siege?.[index];
    if (!world.terror || !door) return;
    if (door.thief !== undefined) world.thief = { act: door.act, at: door.thief };
    else delete world.thief;
    if (door.cow) {
      world.terror.cow = true;
      if (door.leg) useLeg(this.save, this.kit.id);
    } else delete world.terror.cow;
    void this.travel('act', door.act);
  }

  /**
   * The run's end on the save (HOR-8155): its deepest tier, its time and kills kept as the class's best where they
   * rank above it (a death and the blue portal alike), and The Infernal Siege opened where it's due. Returns its place.
   */
  private siegeRecord() {
    const world = this.world;
    const siege = world.siege!;
    noteDepth(siege, world.time);
    const place = { tier: siege.deepest, time: siegePlayed(siege, world.time), kills: world.kills, ...(siege.infernal && { infernal: true as const }) };
    // A ?siege test run keeps nothing.
    if (this.offRecord) return { place, best: false };
    return { place, best: siegeEnded(this.save, this.kit.id, place) };
  }

  /** The run's name on its screens: "The Siege · Terror 87". */
  private siegeName() {
    const siege = this.world.siege;
    return `${siege?.infernal ? INFERNAL_NAME : SIEGE_NAME} · Terror ${this.world.terror?.tier ?? 1}`;
  }

  /**
   * The blue Town Portal (HOR-8155): home with everything carried, straight to the camp (HOR-8286). The floor's gold and
   * chests come with her (its gear stays, as through any act's portal), she's banked as she stands and the run's place
   * goes on the save. A Hardcore hero leaves alive. The gate's fall (`gateFell`, updateSiege) ends it the same way, its
   * screen saying how deep she got.
   */
  private siegeExit(gateFell = false) {
    const world = this.world;
    this.state = 'dead';
    this.clearing?.exits?.remove();
    this.leaveSmith();
    this.clearing = null;
    this.hud.noticesClearOf(null);
    play('portal.enter');
    const taken = gatheredParts(this.collectFloorLoot());
    const { place, best } = this.siegeRecord();
    if (this.whose === 'hero' && !this.offRecord) bankHero(this.save, takeSnapshot(this.runHost()));
    this.runSaver.ended(this.kit.id);
    this.hcEnd();
    writeSave(this.save, true);
    const earned = this.bankGold(true, 'won');
    this.depositGold(true);
    const lines = siegeEndLines({ ...place, level: this.level, earned, best, gate: gateFell, name: world.siege?.infernal ? INFERNAL_NAME : SIEGE_NAME, taken });
    // The blue portal goes straight to the camp (HOR-8286), its place said there (HOR-8735); the gate's fall (updateSiege)
    // has its screen.
    if (!gateFell) {
      this.arrivalNote = siegeArrivalLine(place, best);
      return this.follow(() => this.toMenu());
    }
    this.showEnding({ title: SIEGE_GATE_FELL, summary: summaryOf(lines), lines, victory: true }, this.endingActions(() => this.siegeAgain()));
  }

  /** The HUD's Siege rows at world time `now` (HOR-8155, siege.ts siegeRows), the tier gold as it rises. */
  private siegeRows(now: number): { text: string; color: 'white' | 'gold' }[] {
    const siege = this.world.siege;
    if (!siege) return [];
    const [tier, next] = siegeRows(siegeTier(siege, now), siegeNextIn(siege, now));
    const rose = this.siegeRose;
    const since = rose ? now - rose.at : Infinity;
    const rows: { text: string; color: 'white' | 'gold' }[] = [
      { text: tier, color: since < (rose?.tiers ? SIEGE_JUMP_SHOWN : SIEGE_RISE_SHOWN) ? 'gold' : 'white' },
      ...(next ? [{ text: next, color: 'white' as const }] : []),
    ];
    if (rose?.tiers && since < SIEGE_JUMP_SHOWN) rows.push({ text: jumpLine(rose.tiers), color: 'gold' });
    // The fast act still in reach (HOR-8735), counting down the act's own time (HOR-8740), "Clear in 0:41: +2 min", while
    // the act runs: never at its boss's portals.
    const act = siege.held === undefined && !this.clearing ? actJumpRow(now - (siege.actAt ?? this.world.actStart)) : null;
    if (act) rows.push({ text: act, color: 'white' });
    return rows;
  }

  /**
   * The HUD's Pit row (HOR-8735, a player on the beta): the fast clear still in reach in a climb's tier, under its clock,
   * "Clear by 3:30: +3 tiers" then "Clear by 5:00: +2 tiers" (endLines.ts fastClearRow), none past them. Not in a replay,
   * which opens nothing, nor an uber's or the finale's tier, whose clear opens the next alone, nor once its boss falls.
   */
  private pitRows(): { text: string; color: 'white' | 'gold' }[] {
    const world = this.world;
    const terror = world?.terror;
    if (!terror || terror.replay || terror.uber || terror.finale || world.training || world.craft || world.siege || this.won || this.clearing) return [];
    const row = fastClearRow(this.difficultyTime());
    return row ? [{ text: row, color: 'white' }] : [];
  }

  /** PLAY AGAIN after a run of The Siege: the same row again, from the waypoint's start (a test run's at once). */
  private siegeAgain() {
    if (this.siegeDebug) return void this.startDebugSiege(this.kit, !!this.world?.siege?.infernal);
    this.startAt(this.kit, { kind: 'siege', infernal: !!this.world?.siege?.infernal && infernalOpen(this.save, this.kit.id) });
  }

  // ——— The training ground (HOR-3185, trainingGround.ts) ———

  /**
   * The waypoint's Training Ground: the class's hero as she stands (her saved run's, banked over her bank where it's
   * further on, meta.ts standingHero) into the Arreat Summit with the open tier's dummies. Her saved run stays as it is.
   */
  private startTraining(kit: Kit) {
    const record = terrorOf(this.save, kit.id);
    const hero = record ? standingHero(this.save, kit.id) : null;
    if (!record || !hero) return this.toMenu();
    return this.startClass(kit, 'hell', tierStart(hero, { tier: record.open, act: TRAINING_ACT, affixes: [] }, 0), 'training');
  }

  /** Larzuk in the training ground: his look, and walking up to him. */
  private trainer: { smith: SmithView; walkUp: SmithWalkUp } | null = null;

  /**
   * Each frame there: Larzuk stands beside where she arrived, lit under the pointer; walking up to him (or a click on
   * him) opens his menu. True when it opened, which holds the run.
   */
  private updateTrainer(dt: number): boolean {
    const world = this.world;
    const training = world.training;
    if (!training) return false;
    if (!this.trainer) {
      const id = 'larzuk';
      void smithArt(id);
      loadSounds((key) => key === greeting(id) || key === farewell(id));
      const smith = new SmithView(world, id, training.origin.x + TRAINER_SPOT.x, training.origin.y + TRAINER_SPOT.y);
      // He stands out of reach of where she arrives (TRAINER_SPOT): walking up to him opens his menu.
      this.trainer = { smith, walkUp: new SmithWalkUp() };
    }
    const { smith, walkUp } = this.trainer;
    smith.update(world, dt);
    const { hover } = this.input;
    const { x, y } = this.layer.position;
    smith.light(!!hover && onSmith((hover.x - x) / this.scale - smith.x, (hover.y - y) / this.scale - smith.y));
    if (!walkUp.step(world.player.x - smith.x, world.player.y - smith.y, !!this.turnNow?.loot)) return false;
    this.showTrainerMenu();
    return true;
  }

  /** Larzuk goes: a new run, or back to the camp. */
  private removeTrainer() {
    this.trainer?.smith.remove();
    this.trainer = null;
  }

  /**
   * Larzuk's menu over him, as D2 lists an NPC's lines: Trade (his window: the stash and her gear, his wares), how many
   * dummies and what they are, their Terror tier and whether they can be killed (HOR-8670) (each a click to the next),
   * the meter's reset, and the way back to the camp. Each change stands new dummies and starts the meter over.
   */
  private showTrainerMenu(page: 'main' | 'presets' = 'main') {
    const world = this.world;
    const training = world.training;
    const trainer = this.trainer;
    if (!training || !trainer) return;
    const reopen = () => {
      this.hud.hideNpcMenu();
      this.showTrainerMenu();
    };
    const reopenPresets = () => {
      this.hud.hideNpcMenu();
      this.showTrainerMenu('presets');
    };
    const type = monsterType(training.kind);
    const nextCount = nextOf(DUMMY_COUNTS, training.count);
    const nextKind = nextOf(DUMMY_KINDS, training.kind);
    const tier = trainingTier(world, training);
    const nextTier = nextOf(trainingTiers(training.open), tier);
    const summary = (preset: Pick<TrainingPreset, 'count' | 'kind' | 'tier'>) => `${countName(preset.count)} · ${preset.tier} · ${dummyImmunityLabel(preset.kind)}`;
    const applyPreset = (preset: TrainingPreset) => {
      setTrainingTier(world, training, nearestTier(training.open, preset.tier));
      setDummies(training, preset.count, preset.kind, preset.undying);
      this.resetMeter();
      reopenPresets();
    };
    const saveSlot = (slot: number) => {
      saveTrainingPreset(slot, { name: `Slot ${slot + 1}`, count: training.count, kind: training.kind, tier, undying: training.undying });
      reopenPresets();
    };
    const rows: NpcMenuRow[] =
      page === 'presets'
        ? [
            ...builtinTrainingPresets(training.open).map((preset) => ({
              label: preset.name,
              note: { text: summary(preset), color: 'grey' as const },
              run: () => applyPreset(preset),
            })),
            ...loadTrainingPresets().map((saved, slot) => ({
              label: saved?.name ?? `Slot ${slot + 1}`,
              note: { text: saved ? summary(saved) : 'Empty', color: 'grey' as const },
              disabled: !saved,
              run: () => {
                if (saved) applyPreset(saved);
              },
            })),
            ...[0, 1, 2].map((slot) => ({
              label: `Save to Slot ${slot + 1}`,
              note: { text: summary({ count: training.count, kind: training.kind, tier }), color: 'grey' as const },
              run: () => saveSlot(slot),
            })),
            {
              label: 'Back',
              run: () => {
                this.hud.hideNpcMenu();
                this.showTrainerMenu();
              },
            },
          ]
        : [
            {
              label: 'Trade',
              run: () => {
                this.hud.hideNpcMenu();
                this.openSmith('larzuk');
              },
            },
            {
              label: `Dummies: ${countName(training.count)}`,
              note: { text: `Next: ${countName(nextCount)}`, color: 'grey' },
              run: () => {
                setDummies(training, nextCount, training.kind);
                this.resetMeter();
                reopen();
              },
            },
            {
              label: `Target: ${trMonster(type.name)}`,
              note: { text: immuneLine(type.immune), color: 'grey' },
              run: () => {
                setDummies(training, training.count, nextKind);
                this.resetMeter();
                reopen();
              },
            },
            // HOR-8670: the dummies as a Terror tier's monsters (her open tier first), and unkillable to read damage over time.
            {
              label: `Terror tier: ${tier}`,
              note: { text: `Next: ${nextTier}`, color: 'grey' },
              run: () => {
                setTrainingTier(world, training, nextTier);
                this.resetMeter();
                reopen();
              },
            },
            {
              label: training.undying ? UNKILLABLE_ON : UNKILLABLE_OFF,
              note: { text: UNKILLABLE_NOTE[training.undying ? 'on' : 'off'], color: 'grey' },
              run: () => {
                setDummies(training, training.count, training.kind, !training.undying);
                this.resetMeter();
                reopen();
              },
            },
            // QoL suite #5: three ready setups, three saved slots, and saving the setup in front of her.
            {
              label: 'Presets',
              run: () => {
                this.hud.hideNpcMenu();
                this.showTrainerMenu('presets');
              },
            },
            {
              label: 'Reset the meter',
              run: () => {
                this.resetMeter();
                this.hud.hideNpcMenu();
                this.state = 'playing';
              },
            },
            this.keepRow(reopen),
            {
              label: 'Back to the camp',
              run: () => {
                this.hud.hideNpcMenu();
                this.leaveTraining();
              },
            },
          ];
    const { x, y } = this.layer.position;
    const rect = this.app.canvas.getBoundingClientRect();
    const k = rect.width / this.app.screen.width;
    const smith = trainer.smith;
    const at = { x: rect.left + (x + smith.x * this.scale) * k, y: rect.top + (y + (smith.y - TRAINER_HEIGHT) * this.scale) * k };
    this.state = 'town';
    this.walkTarget = null;
    this.moving = false;
    const close = () => {
      if (this.world === world && world.training) this.state = 'playing';
    };
    if (!this.hud.showNpcMenu(at, rows, close)) close();
  }

  /**
   * The kept result (HOR-9432, trainingCompare.ts): A, frozen, for this visit's world only. On the game, never the world,
   * so nothing of it reaches the sim, a save or a replay; leaving drops it.
   */
  private kept: { world: World; result: KeptResult } | null = null;

  /**
   * The meter's window as it runs (HOR-9432): what it showed; where it opened (`open`, SETTLE past the meter's first hit:
   * its seconds into the meter and the meter's damage then), and B's measure frozen once it has run A's seconds.
   */
  private meterWindow: { meter: DamageMeter; sample: WindowSample; second: number; open: { seconds: number; damage: number } | null; frozen: Measure | null } | null = null;

  /** This visit's kept result, if any. */
  private keptResult() {
    return this.kept && this.kept.world === this.world && this.world.training ? this.kept.result : null;
  }

  /** The window of the meter under way, begun again with each new meter (a reset, a gear change, new dummies). */
  private trainingWindow() {
    const meter = this.world.meter;
    if (!meter) return null;
    if (this.meterWindow?.meter !== meter) this.meterWindow = { meter, sample: newSample(), second: -1, open: null, frozen: null };
    return this.meterWindow;
  }

  /** The window now as a measure: its seconds and damage since it opened (none before), its setup, a copy of what it showed. */
  private measure(live: NonNullable<Game['meterWindow']>): Measure {
    const { world } = this;
    const training = world.training!;
    const { sample, meter, open } = live;
    return {
      seconds: open ? world.time - meter.start - open.seconds : 0,
      damage: open ? meter.list.reduce((sum, s) => sum + s.damage, 0) - open.damage : 0,
      setup: { kind: training.kind, count: training.count, tier: trainingTier(world, training), undying: training.undying },
      sample: { firstHit: sample.firstHit, summons: sample.summons, effects: new Set(sample.effects) },
    };
  }

  /**
   * Each frame in the training ground (HOR-9432): the meter's first hit, the window opening SETTLE seconds after it, once
   * a second the summons and effects standing, and B frozen as its window reaches A's seconds. It only reads the world.
   */
  private noteTraining() {
    const live = this.trainingWindow();
    if (!live) return;
    const { world } = this;
    const seconds = world.time - live.meter.start;
    if (live.sample.firstHit === null && live.meter.list.some((s) => s.damage > 0)) noteHit(live.sample, seconds);
    if (!live.open && windowOpens(live.sample, seconds, this.keptResult()?.seconds)) live.open = { seconds, damage: live.meter.list.reduce((sum, s) => sum + s.damage, 0) };
    const second = Math.floor(seconds);
    if (second !== live.second) {
      live.second = second;
      noteSetup(live.sample, minionsUp(world), heroBuffs(world).map((b) => b.id));
    }
    const kept = this.keptResult();
    if (kept && live.open && !live.frozen && windowDone(kept, seconds - live.open.seconds)) {
      live.frozen = this.measure(live);
      this.dps = null;
    }
  }

  /**
   * Larzuk's row for the kept result (HOR-9432): Keep this result, once its window has run KEEP_MIN seconds (SETTLE past
   * the first hit), which keeps it and starts the meter over for B; or, while one is kept, Clear the kept result, its
   * numbers and leading skills under.
   */
  private keepRow(reopen: () => void): NpcMenuRow {
    const kept = this.keptResult();
    if (kept) {
      return {
        label: 'Clear the kept result',
        note: { text: keptResultNote(kept), color: 'grey' },
        run: () => {
          this.kept = null;
          this.dps = null;
          reopen();
        },
      };
    }
    const { world } = this;
    const live = this.trainingWindow();
    const ready = !!live?.open && world.time - live.meter.start - live.open.seconds >= KEEP_MIN;
    return {
      label: 'Keep this result',
      // Its seconds from the first hit: the window opens SETTLE after it.
      note: { text: ready ? 'Compare your next gear with it' : `Fight ${SETTLE + KEEP_MIN} seconds first`, color: 'grey' },
      disabled: !ready,
      run: () => {
        if (!ready) return;
        this.keepNow();
        this.hud.hideNpcMenu();
        this.state = 'playing';
      },
    };
  }

  /** Keeps the meter's result as A (HOR-9432) and starts it over: B is what it reads from now. */
  private keepNow() {
    const { world } = this;
    this.noteTraining();
    const live = this.trainingWindow();
    if (!live?.open || !world.training) return;
    const leading = namedLines(meterLines(world.meter, world.time), (id) => this.build.skills.some((s) => s.id === id)).map((line) => line.name);
    this.kept = { world, result: keepResult(this.measure(live), leading) };
    this.resetMeter();
  }

  /** The meter starts over now (HOR-3185): its damage, its seconds, and the HUD's lines. */
  private resetMeter() {
    this.world.meter = newMeter(this.world.time);
    this.dps = null;
  }

  /**
   * Out of the training ground, by Larzuk's menu or the Esc menu: back to the camp as from a run's end, with nothing
   * banked, saved or lost. Her gear was written as it changed.
   */
  private leaveTraining() {
    this.hud.hidePause();
    this.removeTrainer();
    // Online (HOR-7092) it keeps nothing: what went to the server as the camp's moves (her gear, Larzuk's trade) is the
    // server's, and whatever else the copy took there (a re-draft, gold banked as the page hid) goes back to its save.
    const online = onlineHere();
    if (online) {
      this.purse.lost(this.world);
      void online.sync.matchServer('training');
    }
    // Any gold it came by (a sale at Larzuk's) into the bank, as a run's end banks it; no restock, no best time.
    else if (this.purse.ended(this.save, this.world) > 0) writeSave(this.save, true);
    this.training = false;
    this.kept = null;
    this.meterWindow = null;
    this.state = 'paused';
    this.toMenu();
  }

  /** The tier the hero just left through its portals (HOR-8286): what it cleared and opened, for the way she took and the tools. */
  private tierDone: { tier: number; open: number; replay?: true } | null = null;

  /**
   * A Terror tier's boss has fallen (HOR-558) and the hero has taken one of his portals (HOR-8286): the tier was cleared
   * as he fell (bossFell): the next one open, the hero kept for the tiers in place of the one before, the three offers
   * new. The run ends here, whichever she took: the floor's gold and chests carried off, its gold banked, Charsi's
   * restocked, an online run's last batch sent with its record.
   */
  private tierVictory() {
    this.state = 'dead';
    const won = this.bossFell();
    this.takeLastPortal(won);
    if (won.kind !== 'tier') return;
    this.bankGold(true, 'won');
    this.depositGold(true);
    this.tierDone = { tier: won.tier, open: won.open, ...(won.replay && { replay: true as const }) };
  }

  /**
   * Through a portal by a Pit tier's fallen boss (HOR-8286): the run ends (tierVictory), then the blue one goes to the
   * camp with everything, "Terror N+1" starts the next tier at once (the owner's call, 19 Nov) and "Replay Terror N"
   * the tier again. No screen between.
   */
  private leaveTier(way: ExitWay, row?: number) {
    play('portal.enter');
    this.tierVictory();
    const done = this.tierDone;
    if (!done) return;
    if (way === 'next') return this.follow(() => this.nextTier(row));
    if (way === 'replay') return this.follow(() => this.replayTier(done.tier));
    this.follow(() => {
      this.tierDone = null;
      // The clear's line said again as the camp stands her (HOR-8735): the blue portal goes there with no screen.
      this.arrivalNote = this.clearLine;
      this.toMenu();
    });
  }

  /**
   * Whether a tier's end offers REPLAY TERROR `tier` (HOR-2527), its portal or its death screen's way: where the
   * waypoint's replay row would start it (tierWays.ts replayable), a cleared tier with a hero for it; never where a start
   * is refused or a Hardcore one would ask its second click (the waypoint says its warning in full); none from the
   * training ground. A test run's always.
   */
  private replayShown(tier: number) {
    if (this.training) return false;
    if (this.terrorDebug) return true;
    const kit = this.kit;
    const record = terrorOf(this.save, kit.id);
    return replayable(tier, {
      cleared: record?.cleared ?? null,
      hero: !!standingBank(this.save, kit.id),
      refused: hardcoreRunRefusal() ?? (hardcore() ? this.unrankedWarning(kit) : null),
    });
  }

  /**
   * The waypoint's rows the "Terror N+1" portals start (HOR-8286, HOR-9240, tierWays.ts nextTierRows): each offer the
   * waypoint shows that plays a plain act, where a start may begin as the replay's may (a hero for it, no refusal). A
   * test run's one (it starts its next tier itself). Empty with none: no such portal.
   */
  private nextRows(): number[] {
    if (this.training) return [];
    if (this.terrorDebug) return [0];
    const kit = this.kit;
    const record = terrorOf(this.save, kit.id);
    if (!record || !standingBank(this.save, kit.id) || hardcoreRunRefusal() || (hardcore() && this.unrankedWarning(kit))) return [];
    return nextTierRows(offersShown(this.save, kit.id, record), TERROR_OFFERS);
  }

  /**
   * REPLAY TERROR N from a tier's end (HOR-2527): the tier just played, again at once, as the waypoint's replay row
   * starts it (startAt, then startReplay: her hero from her bank, an act and affixes rolled anew, Akara's re-draft first
   * if she owes one), so it counts as that row's would. A test run plays its tier again.
   */
  private replayTier(tier: number) {
    this.tierDone = null;
    const kit = this.kit;
    if (this.terrorDebug) return void this.startDebugTier(kit, tier);
    this.startAt(kit, { kind: 'replay', tier });
  }

  /**
   * "Terror N+1" (HOR-8286): the tier the clear opened, at once, by the waypoint's offer `row` its portal named (HOR-9240;
   * a tool's call with none, the first nextRows names), as its row starts it (startAt: the ticket, Akara's re-draft first
   * if she owes one); where that row may no longer start, the camp's waypoint on the new offers. A test run starts the
   * next tier.
   */
  private nextTier(row?: number) {
    const done = this.tierDone;
    this.tierDone = null;
    if (this.terrorDebug && done) return void this.startDebugTier(this.kit, done.tier + 1);
    const rows = this.nextRows();
    const offer = row ?? rows[0];
    if (offer === undefined || !rows.includes(offer)) return this.backToTerror();
    this.startAt(this.kit, { kind: 'terror', offer });
  }

  /**
   * A tier run's death screen (HOR-558), its time up's too: back to the campfire's TERROR (its offers, one rolled anew),
   * Charsi's, or the menu; and the tier again where it may be replayed (HOR-2527), a replay's first.
   */
  private tierDeathWays(): Pick<GameOverView, 'ways' | 'hint'> {
    const record = terrorOf(this.save, this.kit.id);
    const run = this.world.terror;
    const played = { tier: run?.tier ?? 0, replay: !!run?.replay };
    return tierDeathWays(record ? terrorButton(record) : 'TERROR', record?.open ?? null, played, !!run && this.replayShown(run.tier), {
      terror: () => this.backToTerror(),
      replay: () => this.replayTier(played.tier),
      town: () => this.endingActions(() => this.backToTerror()).town(),
      menu: () => this.toMenu(),
    });
  }

  /**
   * To the campfire's TERROR panel with the hero in the light (HOR-558): after a tier, its new offers. Without D2's front
   * end, the first offer at once. A test run starts its tier again.
   */
  private backToTerror() {
    const kit = this.kit;
    if (this.terrorDebug) return void this.startDebugTier(kit, this.world.terror?.tier ?? DEBUG.terror);
    if (!this.frontend || !terrorOf(this.save, kit.id)) {
      if (terrorOf(this.save, kit.id) && keptHero(this.save, kit.id)) return void this.startTerror(kit, 0);
      return this.toMenu();
    }
    this.deposits.arrive();
    // Through the camp (HOR-1131): back by its waypoint, its panel up on the tiers' offers.
    if (this.campOn) return void this.enterCamp(kit, 'terror', true);
    this.state = 'select';
    this.frontend.terror(kit.id);
  }

  /** CONTINUE TO NIGHTMARE (or Hell) after Baal: the whole run through the loading screen into its Act I (HOR-375). */
  private continueRunTo() {
    if (!nextDifficulty(this.difficulty)) return;
    this.afterBaal = null;
    this.baalSlain = null;
    // The next difficulty's clock runs from here (enterNextDifficulty).
    this.won = null;
    this.runOver = false;
    this.deathTime = null;
    // The run goes on with its HUD, whatever screen hid it meanwhile (HOR-468).
    document.body.classList.remove('no-run');
    void this.travel('difficulty');
  }

  /**
   * Behind the loading screen, the run goes on into the next difficulty (HOR-375): the same hero, level, build, gear,
   * belt and inventory, its monsters the difficulty's from here on, and two more skill and two more passive slots
   * (SLOTS_PER_DIFFICULTY: the difficulty's own, upgrades.ts difficultySlots, as a fresh run there starts with, HOR-467),
   * each offered at once as a level-up of new skills or new passives. Griswold's leg or portal
   * comes again in its Act I. Its time from here is kept apart from a fresh run's (meta.ts continuedBest). A snapshot's
   * start (HOR-465) comes this way too, as the hero who beat Baal goes on.
   */
  private enterNextDifficulty() {
    const world = this.world;
    const on = goOnPastBaal(world, this.build);
    if (!on) return;
    const { next } = on;
    this.difficulty = next;
    this.continuedAt = world.time;
    // Its monsters in the continued run's shares of D2's jump (difficulty.ts CONTINUED_TAKEN, HOR-383).
    useDifficulty(next, true);
    this.slotPicks.push(...on.picks);
    // A re-drafted hero's picks that had no slot (HOR-1335) come now, as level-ups after the new slots' cards.
    this.pendingLevelUps += this.redraftOwed;
    this.redraftOwed = 0;
    runUnderway(this.save, this.kit.id, next, world.time / 60);
    writeSave(this.save);
    this.director.continueTo(world);
    this.startCowLevel();
  }

  /**
   * ?slots= (config.ts): the run holds that many skills and passives, filled through its level-ups. A resumed run or the
   * harness's restore gets them as it settles.
   */
  /** ?first=<skill> (config.ts DEBUG.first): the fresh run's first card taken as that skill of the class's, if it is one. */
  private takeDebugFirst() {
    const id = DEBUG.first;
    if (!id || !Object.hasOwn(this.kit.skills, id)) return false;
    applyChoice(this.build, this.world, { type: 'skill', id: id as SkillId, level: 1 });
    return true;
  }

  private debugSlots() {
    if (DEBUG.slots > skillSlots(this.build)) this.build.slots = DEBUG.slots;
  }

  /**
   * The run's time on its difficulty: all of it, or since it continued into this one (HOR-375). Its clock stops as the
   * last boss falls (HOR-965): the looting before his portal isn't the run's time.
   */
  private difficultyTime() {
    return timeOnDifficulty(runClock(this.world.time, this.won?.at ?? null), this.continuedAt);
  }

  /**
   * The run's time on its difficulty as a best time (a ?t= test start doesn't count): a fresh run's on `bestTimes`, which
   * Charsi's stock and gamble go by; a continued difficulty's apart, on `continuedBest` (HOR-375).
   */
  private recordBest() {
    // A tier run sets none (HOR-558): its score is the tier.
    if (DEBUG.start === 0 && !this.world.terror) recordBestTime(this.save, this.difficulty, runClock(this.world.time, this.won?.at ?? null), this.continuedAt);
  }

  /**
   * PLAY AGAIN (HOR-1045): another run on this difficulty, begun as the menu's start begins it (startRun). On Nightmare or
   * Hell that's the hero who beat the difficulty below, kept for it, not a fresh level 1: a death there used to start one,
   * and players read it as their hero lost. Online it's always startRun, which takes the run's ticket first (HOR-7693): a
   * bare reset played a run the server never heard of, no batch carrying what it found, and the first save action
   * naming one of its items was refused and loaded the server's save over the copy, the items and the gold gone.
   */
  private playAgain() {
    if (onlineHere() || heroStart(this.save, this.kit.id, this.difficulty)) void this.startRun(this.kit, this.difficulty);
    else {
      this.reset();
      this.takeBoughtPotions();
    }
  }

  /**
   * A run's belt takes the potions the hero bought from Akara (HOR-3298, akaraWares.ts takeBought), as if each were
   * picked up; what doesn't fit waits for the next. A run CONTINUE put back (`continued`, HOR-5649) takes them as a
   * fresh one does, and its saved run holds them in the same write (takeBoughtContinued).
   */
  private takeBoughtPotions(continued = false) {
    const belt = this.world?.belt;
    if (!belt || !boughtOf(this.save, this.kit.id).length) return;
    // A tier with No Potions in the Belt (HOR-1463) leaves them on her list for a run that can drink them: its run
    // (resume.ts restoreRun's setRun) has its affixes before this.
    if (this.world.terror && beltShut(this.world.terror.affixes)) return;
    // The training ground (HOR-3185) is no run: they wait for one.
    if (this.training) return;
    const taken = continued ? takeBoughtContinued(this.save, this.kit.id, belt, savedRun(this.save, this.kit.id, this.whose)) : takeBought(this.save, this.kit.id, belt);
    if (taken) writeSave(this.save);
  }

  /**
   * The death and victory screens' way on: another run, Charsi's (her upgrades and the gear of the class just played,
   * and from there another run too), or back to the menu (Esc).
   */
  private endingActions(again: () => void = () => this.playAgain()) {
    const menuLabel = this.frontend ? 'Main menu' : 'Choose class';
    const cls = this.kit.id;
    return {
      restart: again,
      town: () => {
        this.openTown({
          cls,
          upgrades: true,
          back: () => this.toMenu(),
          leaveLabel: `${menuLabel} (Esc)`,
          startOn: 'store',
          again,
        });
        this.goldArrives();
      },
      menu: () => this.toMenu(),
      menuLabel,
    };
  }

  /** D2's death or victory screen over the run, drawn by the front end; the plain card without D2's art. */
  private showEnding(view: GameOverView, actions: GameOverActions) {
    this.runOver = true;
    this.syncRunActive();
    // The run's last notices (Baal's loot as it's taken, a sale) would print through the screen's lines: the summary
    // says it all.
    this.hud.clearNotices();
    // The run's damage by source under its lines (HOR-2583).
    // The run's peak DPS under them (HOR-9422), the highest the HUD's total read.
    view = { ...view, damage: this.runTable(), peak: meterPeak(this.world.meter, this.world.time) };
    if (this.frontend) this.frontend.ending(this.campOn ? campEnding(view) : view, actions);
    else this.hud.showGameOver(view, actions);
  }

  /**
   * Baal's gold and the chests still lying there, wherever they lie (HOR-857, HOR-886, ending.ts gatherFloor), as his
   * portal takes her. His gear stays where it fell, as through every act's portal (HOR-1238): she picked up what she
   * wanted while the portal waited, and nothing else from the floor goes into her bag or the stash but its keys, organs
   * and essences, picked up as a walk onto them would (HOR-6887, pickups.ts takeEndLoot). What's taken leaves the floor,
   * so it isn't still lying there under the screen.
   */
  private collectFloorLoot() {
    const world = this.world;
    const { player } = world;
    takeEndLoot(world);
    const gathered = gatherFloor(world.pickups);
    // With a Terror tier's +25% gold an affix, as the piles walked onto take it (pickups.ts, HOR-1018).
    world.gold += gathered.gold * (player.goldGain + runPay(world).gold);
    for (const p of gathered.gone) {
      p.dead = true;
      p.sprite.destroy();
      p.label?.destroy();
    }
    compact(world.pickups);
    // The chests the hero hadn't reached, and any she had that hadn't opened yet, open now (HOR-886): the run moves on
    // without them otherwise, and Baal's kept hero (resume.ts takeSnapshot) never carries an unopened one.
    this.pendingChests.push(...gathered.chests);
    const opened: ChestLine[] = [];
    while (this.pendingChests.length > 0) opened.push(...this.openNextChest(false));
    return { ...gathered, opened };
  }

  /** " on Nightmare" for the run's summary, nothing on Normal; " on Terror tier 7" in a tier run (HOR-558). */
  private onDifficulty() {
    if (this.world?.terror) return ` on Terror tier ${this.world.terror.tier}`;
    return this.difficulty === 'normal' ? '' : ` on ${DIFFICULTY_NAMES[this.difficulty]}`;
  }

  /**
   * Banks the run's gold as it ends or is left; `best` counts its time toward its difficulty's best one (a run left
   * early doesn't). Returns all the run's gold, what was banked as the page was hidden included (HOR-322).
   */
  private bankGold(best = true, end: GameEnd = 'quit') {
    const earned = this.purse.ended(this.save, this.world);
    if (best) this.recordBest();
    // Charsi has new gear and a new gamble for the class after each of its runs; the run is no longer under way. Online
    // (HOR-7089) the server rolls them with its own seed as the run's last batch ends it, and the copy becomes its save.
    if (!this.onlineRun) restock(this.save, this.kit.id, this.difficulty, this.world.time / 60);
    // Onto disk at once (HOR-529): the app may be closed right after Save and Exit or a run's end.
    writeSave(this.save, true);
    void this.onlineRun?.finish(end, this.onlineRecord(end));
    return earned;
  }

  /**
   * The run's gold found so far is in the bank now (HOR-411): on screen the HUD's counts down to nothing, with D2's gold
   * sound (`sound`) where the HUD shows, and Charsi's gold box will count up by as much as her window next opens.
   */
  private depositGold(sound: boolean) {
    if (!this.deposits.deposit(this.purse.found(this.world), performance.now()) || !sound) return;
    const run = this.runId;
    setTimeout(() => {
      if (this.runId === run) play('pickup.gold');
    }, DEPOSIT_DELAY * 1000);
  }

  /** Charsi's window after a run, or after Baal (HOR-411): the run's gold arrives in the bank's gold box, "+N" over it. */
  private goldArrives() {
    const amount = this.deposits.arrive();
    if (!amount || this.state !== 'town') return;
    this.hud.goldArrives(amount, this.save.gold);
    const run = this.runId;
    setTimeout(() => {
      if (this.runId === run && this.state === 'town') play('pickup.gold');
    }, DEPOSIT_DELAY * 1000);
  }

  /**
   * The page is hidden or closing (HOR-322): during a run its gold is banked now, as Save and Exit's would be, and
   * comes off the run's, so its end banks only what it finds after. Unlike an end, it doesn't restock Charsi or set a
   * best time: the run goes on when the page comes back (runSave.ts RunGold). How far it has got is kept with it, for
   * her restock should the page never come back (HOR-324, meta.ts restockLeft).
   */
  private bankHidden() {
    // The training ground (HOR-3185) keeps nothing of its own: her gear is written as it changes.
    if (!this.purse.running || this.training) return;
    // The hero as she stands too (HOR-765), before any gold is banked: written together, the bank never holds a chest's
    // gold while the saved run still has that chest to open.
    this.checkpointRun();
    // Past the last boss (HOR-965) there's no saved run: the hero kept as he fell is kept again as she stands, so a tab
    // closed before his portal keeps what she has gained since.
    if (this.won) attempt('won: the kept hero', () => winAtPortal(this.save, this.winRun(), this.won!));
    runUnderway(this.save, this.kit.id, this.difficulty, this.world.time / 60);
    // Onto disk at once (HOR-529): a page hidden may be the app closing.
    if (!this.purse.hidden(this.save, this.world)) writeSave(this.save, true);
  }

  /**
   * Charsi's: her music and greeting, then her window as `scope` has it (HOR-129). The act's smith by its portal
   * (HOR-489) greets in her own voice over the act's music, which plays on.
   */
  private openTown(scope: TradeScope) {
    // From the menu or the campfire no run shows under the shop, not even the last one; after a run, or over the run
    // at a smith's, its HUD stays.
    // The camp's own windows (HOR-1130) stand over the camp, as D2's over its town.
    document.body.classList.toggle('no-run', !this.world || (this.state !== 'dead' && !this.midRunWindow(scope) && !this.camp));
    this.trade = scope;
    this.gambled = null;
    this.stashTab = null;
    if (!this.midRunWindow(scope)) playMusic('town');
    const hello = scope.greeted ? null : scope.keeper ? scope.keeper.greeting : greeting(scope.smith ?? 'charsi');
    if (hello) play(hello);
    this.showTown();
  }

  /**
   * The act's smith by its portal (HOR-489): her window over the run, held meanwhile (its clock stands still: update()
   * runs only in play), for the run's hero. As at Baal's wares (HOR-375), what the run has found so far is banked to
   * spend. Closing it puts her back in the field beside the smith and the portal, where she stood: not on her way into
   * it, though her feet may be on its gate (HOR-4924, actPortal.ts heldEntry).
   */
  private openSmith(id: SmithId) {
    const world = this.world;
    this.walkTarget = null;
    this.moving = false;
    // Checkpointed before the bank, as a hidden page's is (bankHidden, HOR-765).
    const kept = this.checkpointRun();
    if (!this.purse.hidden(this.save, world) && kept) writeSave(this.save);
    this.depositGold(false);
    this.openTown({
      cls: this.kit.id,
      upgrades: smithWares(id).ranks,
      smith: id,
      back: () => {
        this.state = 'playing';
        this.callPortal(null);
        for (const p of this.redPortals()) heldEntry(p.entry);
      },
      leaveLabel: 'Back (Esc)',
      startOn: 'store',
      resurrects: true,
    });
    this.goldArrives();
  }

  /**
   * The Siege's stash chest (HOR-8700, stashChest.ts): the class's stash beside the run's hero, the camp's chest's window
   * over the run, held meanwhile, as a smith's mid-run (openSmith: checkpointed, the run's gold so far banked). What goes
   * in is the stash's for good. Never in Hardcore, where no chest stands (a Hardcore run moves nothing into the stash:
   * runPatch.ts bodyFault, HOR-7598).
   */
  private openSiegeStash() {
    const world = this.world;
    if (!world?.siege || hardcore()) return;
    this.walkTarget = null;
    this.moving = false;
    const kept = this.checkpointRun();
    if (!this.purse.hidden(this.save, world) && kept) writeSave(this.save);
    this.depositGold(false);
    this.openTown({
      ...chestWindow(),
      cls: this.kit.id,
      back: () => {
        this.state = 'playing';
        this.callPortal(null);
      },
    });
    this.goldArrives();
  }

  /** Whether a trade window stands over the run (a smith's, HOR-489; the Siege's stash chest's, HOR-8700). */
  private midRunWindow(scope: TradeScope | null | undefined) {
    return !!scope?.smith || !!scope?.midRun;
  }

  /**
   * The Resurrect line of a window mid-run (HOR-1687, scope.resurrects) while `cls`'s mercenary is dead: his name and
   * his price at the run's level, paid from the bank (the run's gold so far banked as the window opened). Paid, he's up
   * at the hero's side at full life and the save forgets his death.
   */
  private resurrectLine(cls: ClassName, refresh: () => void): TownResurrect | undefined {
    const merc = activeMerc(this.save, cls);
    if (!merc?.record.dead) return undefined;
    const level = mercLevelWith(merc.type, this.world.player.level);
    const price = resurrectPrice(level);
    return {
      name: mercName(merc.type, merc.record.name),
      price,
      canPay: this.save.gold >= price,
      run: () => {
        if (!resurrect(this.save, cls, level)) return;
        writeSave(this.save);
        reviveMerc(this.world);
        refresh();
      },
    };
  }

  /** The smith goes with the field: through the portal, or a new run. */
  private leaveSmith() {
    this.clearing?.smith?.remove();
    // The Siege's stash chest too (HOR-8700): it stays with the exits.
    this.clearing?.chest?.remove();
    // Tyrael too, after Baal (HOR-3194): he stays with the field.
    this.clearing?.tyrael?.remove();
    this.shadows.casters = [];
  }

  /** Who keeps the trade window open: the act's smith, the camp's Gheed or stash (HOR-1130), or Charsi. */
  private vendor() {
    return this.trade?.keeper?.name ?? SMITHS[this.trade?.smith ?? 'charsi'].name;
  }

  /**
   * Charsi's Forge for hero `cls` (HOR-6256, docs/reference/items.md#charsis-forge): the anvil's item as her page shows
   * it at `level`, and her services, each try a save action (forgeTry): rolled on this device offline, by the account
   * object online (HOR-7092, HOR-7493).
   */
  private forgeActions(cls: ClassName, level: number, refresh: () => void): ForgeActions {
    return {
      view: () => {
        const found = this.anvil ? anvilItem(this.save, cls, this.anvil) : null;
        if (!found) {
          if (this.anvil !== null || this.autoTemper.progress.running) this.autoTemperStop(true);
          this.anvil = null;
          this.autoTemperTargetsItem = null;
          return null;
        }
        // A new item on the anvil stops any run and picks fresh target lines for it.
        if (this.autoTemperTargetsItem !== found.item.id) {
          if (this.autoTemperTargetsItem !== null) this.autoTemperStop(true);
          if (this.autoTemper) this.autoTemper.open = false;
          this.autoTemperTargetsItem = found.item.id;
          const lines = itemTemperLines(found.item);
          const keys = lines.map((line) => line.key);
          const valid = this.autoTemper.cfg.targets.filter((key) => keys.includes(key));
          this.autoTemper.cfg = { ...this.autoTemper.cfg, targets: valid.length ? valid : keys.length ? [keys[0]] : [] };
        }
        return { anvil: anvilView(found.item, essencesOf(this.save, cls), cls, level), icon: itemIcon(this.art.items, found.item), cls, level };
      },
      showing: (on) => {
        this.forgeUp = on;
        if (!on) {
          this.autoTemperStop(true);
          if (this.autoTemper) this.autoTemper.open = false;
        }
      },
      clear: () => {
        this.autoTemperStop(true);
        if (this.autoTemper) this.autoTemper.open = false;
        this.autoTemperTargetsItem = null;
        this.anvil = null;
      },
      essences: () => essencesOf(this.save, cls),
      act: (act, tell) => {
        // Manual Forge services do nothing while Auto-Temper runs.
        if (this.autoTemper.progress.running) return Promise.resolve({ text: '', color: 'grey' as const });
        return this.forgeTry(cls, level, act, refresh, tell);
      },
      auto: this.autoTemperControls(cls, level, refresh),
    };
  }

  /** QoL suite #12: an item's temper lines with their current held tempers attached (for the cap check in canRepeat). */
  private autoTemperHeldLines(item: Item): (TemperLine & { held: number })[] {
    const lines = itemTemperLines(item);
    const { h: _h, ...forge } = item.forge ?? {};
    const by = heldByLine(lines, forge);
    return lines.map((line) => ({ ...line, held: by[line.key] ?? 0 }));
  }

  /** Stops Auto-Temper's timer and run; `resetProgress` clears the counts and banner (item changed or window closed). */
  private autoTemperStop(resetProgress = true) {
    if (this.autoTemperTimer) {
      clearTimeout(this.autoTemperTimer);
      this.autoTemperTimer = 0;
    }
    this.autoTemperRun = null;
    // A bare Game made in tests (Object.create) never ran the field initializers; there is no Auto-Temper state to clear.
    if (!this.autoTemper) return;
    this.autoTemper.step = null;
    if (resetProgress) {
      this.autoTemper.progress = { running: false, tries: 0, landed: 0, misses: 0, undos: 0, cleans: 0, spent: 0 };
      this.autoTemper.result = null;
    } else if (this.autoTemper.progress.running) this.autoTemper.progress = { ...this.autoTemper.progress, running: false };
  }

  /** Schedules the next Auto-Temper step on a timer (offline's 140ms animation pace, or a short retry while a roll waits). */
  private autoTemperSchedule(run: NonNullable<Game['autoTemperRun']>, delay: number) {
    if (this.autoTemperTimer) clearTimeout(this.autoTemperTimer);
    this.autoTemperTimer = window.setTimeout(() => {
      this.autoTemperTimer = 0;
      if (this.autoTemperRun === run) this.autoTemperPump();
    }, delay);
  }

  /** Starts one Auto-Temper run: lands +1 on the chosen targets, then stops on its own (never loops for more). */
  private autoTemperStart(cfg: AutoTemperConfig, cls: ClassName, level: number, refresh: () => void) {
    if (this.autoTemper.progress.running || this.forgeBusy || this.forgeWaiting || onlineHere()?.sync.rolling || !this.anvil) return;
    const found = anvilItem(this.save, cls, this.anvil);
    if (!found) return;
    const baseLines = itemTemperLines(found.item);
    const keys = new Set(baseLines.map((line) => line.key));
    const targets = cfg.targets.filter((key) => keys.has(key));
    if (!targets.length) return;
    const essences = essencesOf(this.save, cls);
    if (essences < TEMPER_COST) return;
    const { h: _h, ...forge } = found.item.forge ?? {};
    const by = heldByLine(baseLines, forge);
    const held = baseLines.reduce((sum, line) => sum + Math.max(0, by[line.key] ?? 0), 0);
    const cap = temperCap(itemCapLines(found.item));
    if (!(held < cap || (cfg.autoClean && !cfg.stopAtCap))) return;
    const startGood = targets.reduce((sum, key) => sum + Math.max(0, by[key] ?? 0), 0);
    const beforeView = anvilView(found.item, 0, cls, level);
    const beforeText = targets.map((key) => beforeView.lines.find((line) => line.key === key)?.text ?? key).join(', ');
    const runCfg: AutoTemperConfig = { ...cfg, targets };
    this.autoTemper.cfg = runCfg;
    this.autoTemper.progress = { running: true, tries: 0, landed: 0, misses: 0, undos: 0, cleans: 0, spent: 0 };
    this.autoTemper.step = null;
    this.autoTemper.result = null;
    this.autoTemperRun = { cls, level, refresh, itemId: found.item.id, cfg: runCfg, goalGood: startGood + 1, justLandedOffTarget: false, targetKeys: new Set(targets), beforeText };
    refresh();
    this.autoTemperPump();
  }

  /** One Auto-Temper decision: asks nextAutoTemperStep, runs its act through the normal Forge path, or finishes the run. */
  private autoTemperPump() {
    const run = this.autoTemperRun;
    if (!run || !this.autoTemper.progress.running) return;
    if (!this.forgeUp || this.anvil !== run.itemId) {
      this.autoTemperStop(true);
      run.refresh();
      return;
    }
    // A try still out (online's seed, or a stock roll): never double-fire while waiting.
    if (this.forgeWaiting || this.forgeBusy) {
      this.autoTemperSchedule(run, onlineHere() ? 50 : 140);
      return;
    }
    const found = anvilItem(this.save, run.cls, run.itemId);
    if (!found) {
      this.autoTemperStop(true);
      run.refresh();
      return;
    }
    const item = found.item;
    const baseLines = itemTemperLines(item);
    const { h: _h, ...forge } = item.forge ?? {};
    const budgetLeft = Math.max(0, run.cfg.budget - this.autoTemper.progress.spent);
    const next = nextAutoTemperStep(
      {
        lines: baseLines,
        cap: temperCap(itemCapLines(item)),
        forge,
        forgeLast: item.forgeLast,
        essences: essencesOf(this.save, run.cls),
        budgetLeft,
        goalGood: run.goalGood,
        justLandedOffTarget: run.justLandedOffTarget,
      },
      run.cfg,
    );
    if ('stop' in next) {
      this.autoTemperFinish(next.stop, run, item);
      return;
    }
    this.autoTemper.step = next.act;
    void this.autoTemperAct(next.act, run);
  }

  /** Runs one Auto-Temper forge act and continues in its completion callback (offline after 140ms; online at once). */
  private autoTemperAct(act: 'temper' | 'undo' | 'clean', run: NonNullable<Game['autoTemperRun']>) {
    const before = essencesOf(this.save, run.cls);
    void this.forgeByAction(run.cls, run.level, act, run.refresh).then((told) => {
      if (this.autoTemperRun !== run) return;
      // Nothing attempted (another roll waiting, or a manual try): retry shortly without counting a try.
      if (!told.text && told.color === 'grey') {
        this.autoTemperSchedule(run, onlineHere() ? 50 : 140);
        return;
      }
      const after = essencesOf(this.save, run.cls);
      const cost = Math.max(0, before - after);
      const p = this.autoTemper.progress;
      const next: AutoTemperProgress = { ...p, spent: p.spent + cost };
      if (act === 'temper') next.tries = p.tries + 1;
      if (act === 'undo' && cost > 0) next.undos = p.undos + 1;
      if (act === 'clean' && cost > 0) next.cleans = p.cleans + 1;
      const foundNow = anvilItem(this.save, run.cls, run.itemId);
      const item = foundNow?.item ?? null;
      if (told.color === 'red' || !item) {
        this.autoTemper.progress = next;
        this.autoTemperFinish('error', run, item);
        return;
      }
      const baseLines = itemTemperLines(item);
      if (act === 'temper') {
        if (item.forgeLast) {
          next.landed = p.landed + 1;
          run.justLandedOffTarget = !run.targetKeys.has(lineOwner(baseLines, item.forgeLast));
        } else {
          next.misses = p.misses + 1;
          run.justLandedOffTarget = false;
        }
      } else run.justLandedOffTarget = false;
      this.autoTemper.progress = next;
      run.refresh();
      // Online: forgeWaiting is already cleared in forgeSettle before this callback, so pump directly; offline's next
      // step waits AUTO_TEMPER_MS for the smooth animated pace.
      if (onlineHere()) this.autoTemperPump();
      else this.autoTemperSchedule(run, AUTO_TEMPER_MS);
    }).catch(() => {
      if (this.autoTemperRun === run) this.autoTemperFinish('error', run, anvilItem(this.save, run.cls, run.itemId)?.item ?? null);
    });
  }

  /** Ends an Auto-Temper run, remembering its config as lastAutoTemper for one-click Repeat Last. */
  private autoTemperFinish(reason: NonNullable<AutoTemperProgress['doneReason']>, run: NonNullable<Game['autoTemperRun']>, item: Item | null) {
    if (this.autoTemperTimer) {
      clearTimeout(this.autoTemperTimer);
      this.autoTemperTimer = 0;
    }
    this.autoTemperRun = null;
    this.autoTemper.step = null;
    this.autoTemper.progress = { ...this.autoTemper.progress, running: false, doneReason: reason };
    this.autoTemper.result = null;
    if (reason !== 'error' && reason !== 'unreachable' && item && (this.autoTemper.progress.tries > 0 || this.autoTemper.progress.cleans > 0)) {
      const view = anvilView(item, 0, run.cls, run.level);
      const summaryParts = run.cfg.targets.map((key) => view.lines.find((line) => line.key === key)?.text ?? key);
      const summary = summaryParts.join(', ');
      this.autoTemper.last = { itemId: run.itemId, cfg: { ...run.cfg, targets: [...run.cfg.targets] }, summaryParts, summary };
      if (reason === 'reached') this.autoTemper.result = { before: run.beforeText, after: summary };
    }
    run.refresh();
  }

  /** ForgeActions.auto: Auto-Temper's UI state and controls, bound to this Forge visit's hero and level. */
  private autoTemperControls(cls: ClassName, level: number, refresh: () => void): AutoTemperControls {
    const running = () => this.autoTemper.progress.running;
    const findItem = () => (this.anvil ? anvilItem(this.save, cls, this.anvil) : null);
    const setCfg = (patch: Partial<AutoTemperConfig>) => {
      if (running()) return;
      this.autoTemper.cfg = { ...this.autoTemper.cfg, ...patch };
      // Changing the run's setup clears the previous run's result strip and counters.
      this.autoTemper.result = null;
      this.autoTemper.progress = { running: false, tries: 0, landed: 0, misses: 0, undos: 0, cleans: 0, spent: 0 };
      refresh();
    };
    return {
      state: () => {
        const found = findItem();
        const lines = found ? this.autoTemperHeldLines(found.item) : [];
        const essences = found ? essencesOf(this.save, cls) : 0;
        const cap = found ? temperCap(itemCapLines(found.item)) : 0;
        const last = this.autoTemper.last;
        const busy = running();
        const canRepeat = !!found && !busy && canRepeatAutoTemper(last, this.anvil, lines, essences, cap);
        const heldTotal = lines.reduce((sum, line) => sum + Math.max(0, (line as typeof line & { held?: number }).held ?? 0), 0);
        const repeatReason =
          last && !busy && !canRepeat
            ? essences < 1
              ? 'Not enough essences'
              : !found || this.anvil !== last.itemId
                ? 'Repeat Last works on the same item'
                : !last.cfg.targets.every((key) => lines.some((line) => line.key === key))
                  ? 'Repeat Last target line is missing'
                  : !(heldTotal < cap || (last.cfg.autoClean && !last.cfg.stopAtCap))
                    ? 'Temper cap reached'
                    : null
            : null;
        return {
          open: this.autoTemper.open,
          running: busy,
          cfg: this.autoTemper.cfg,
          progress: this.autoTemper.progress,
          last,
          lastLabel: last ? repeatAutoTemperLabel(last, lines) : null,
          canRepeat,
          repeatReason,
          essences,
          step: this.autoTemper.step,
          result: this.autoTemper.result,
        };
      },
      toggle: () => {
        if (running()) return;
        this.autoTemper.open = !this.autoTemper.open;
        refresh();
      },
      toggleTarget: (key) => {
        if (running()) return;
        const cfg = this.autoTemper.cfg;
        const on = cfg.targets.includes(key);
        setCfg({ targets: on ? cfg.targets.filter((k) => k !== key) : [...cfg.targets, key] });
      },
      setBudget: (n) => {
        if (running()) return;
        setCfg({ budget: Number.isFinite(n) ? Math.max(1, Math.min(999, Math.floor(n))) : 25 });
      },
      bumpBudget: (delta) => {
        if (running()) return;
        setCfg({ budget: Math.max(1, Math.min(999, this.autoTemper.cfg.budget + delta)) });
      },
      maxBudget: () => {
        if (running()) return;
        const found = findItem();
        const essences = found ? essencesOf(this.save, cls) : 1;
        setCfg({ budget: Math.max(1, Math.min(999, essences)) });
      },
      toggleAutoUndo: () => {
        if (running()) return;
        setCfg({ autoUndo: !this.autoTemper.cfg.autoUndo });
      },
      toggleAutoClean: () => {
        if (running() || this.autoTemper.cfg.stopAtCap) return;
        setCfg({ autoClean: !this.autoTemper.cfg.autoClean });
      },
      toggleStopAtCap: () => {
        if (running()) return;
        setCfg({ stopAtCap: !this.autoTemper.cfg.stopAtCap });
      },
      start: () => {
        if (running()) return;
        this.autoTemperStart(this.autoTemper.cfg, cls, level, refresh);
      },
      repeat: () => {
        if (running()) return;
        const last = this.autoTemper.last;
        const found = findItem();
        if (!last || !found) return;
        if (!canRepeatAutoTemper(last, this.anvil, this.autoTemperHeldLines(found.item), essencesOf(this.save, cls), temperCap(itemCapLines(found.item)))) return;
        this.autoTemperStart(last.cfg, cls, level, refresh);
      },
    };
  }

  /** `actions` that do nothing while a try is out at Charsi's Forge (HOR-6256): its item and essences hold still. */
  private whileForgeIdle(actions: CharacterActions): CharacterActions {
    const held = Object.entries(actions).map(([key, act]) => [key, typeof act === 'function' ? (...args: unknown[]) => (this.forgeBusy ? undefined : (act as (...a: unknown[]) => unknown)(...args)) : act]);
    return Object.fromEntries(held) as CharacterActions;
  }

  /**
   * Charsi's Forge as the camp opens and as each run starts (HOR-6256, HOR-6719): offline, nothing to sync since no
   * service rolls it (HOR-7493: the Forge's tries are save actions, rolled here). What an older build left waiting on
   * hero `cls`'s and her mercenary's items is settled: a try's price held with no answer (Item.forgeHeld) given back,
   * nothing having rolled; essences the service owed (Item.forgeOwed) paid into her inventory, then her stash, as they
   * have room. A claim still waiting on the service (Item.forgeClaim) can't be counted here, and is left on its item.
   * Online the essences owed (HOR-7782's trim, as the server's save came up to version 19) are paid by a save action,
   * `forgeRefund`, the server's save the record (refundOnline).
   */
  private syncForge(cls: ClassName): Promise<void> {
    if (onlineHere()) {
      this.refundOnline(cls);
      return Promise.resolve();
    }
    this.forgeSynced[cls] = performance.now();
    const own = this.ownGear(cls);
    const merc = this.mercGear(cls);
    const items = new Set<Item>([
      ...Object.values(own.worn).filter((item): item is Item => !!item),
      ...awayItems(this.save, cls),
      ...(merc ? Object.values(merc.worn).filter((item): item is Item => !!item) : []),
      ...this.inventoryOf(cls),
      ...storedForgeItems(this.save, cls),
    ]);
    let changed = false;
    let paid = 0;
    for (const item of items) {
      if (item.forgeHeld) {
        const left = giveEssences(this.save, cls, item.forgeHeld);
        if (left) item.forgeHeld = left;
        else delete item.forgeHeld;
        changed = true;
      }
      if (item.forgeOwed) {
        const due = item.forgeOwed;
        const left = giveEssences(this.save, cls, due, true);
        if (left) item.forgeOwed = left;
        else delete item.forgeOwed;
        paid += due - left;
        changed = true;
      }
    }
    if (changed) writeSave(this.save);
    if (paid) this.hud.banner(paid === 1 ? FORGE_REFUND_ONE : FORGE_REFUND.replace('#', String(paid)), 'normal');
    return Promise.resolve();
  }

  /**
   * Online, the essences hero `cls`'s items are owed back (HOR-7782) paid as a save action (saveActions.ts
   * `forgeRefund`): the server pays each once from its own save, the copy following; a new stack's id waits for its
   * seed. Nothing sent with nothing owed; a refusal (no room, a run still open) leaves them owed for the next camp.
   */
  private refundOnline(cls: ClassName) {
    if (!owedItems(this.save, cls).length) return;
    const attempt = () => {
      const r = this.act({ kind: 'forgeRefund', cls }, attempt);
      const paid = r.ok ? (r.done.count ?? 0) : 0;
      if (paid) this.hud.banner(paid === 1 ? FORGE_REFUND_ONE : FORGE_REFUND.replace('#', String(paid)), 'normal');
    };
    attempt();
  }

  /**
   * The item in hand onto Charsi's anvil (HOR-6256): it goes back where it was lifted from, worn or in its grid, and the
   * anvil names it. Gear the Forge doesn't take (a charm, a jewel, an essence) stays in the hand with her refusal.
   */
  private toAnvil(refresh: () => void) {
    const held = this.save.cursor;
    if (!held) return;
    if (!forgeable(held.item)) return this.hud.refuse(ANVIL_REFUSAL);
    // With no room anywhere for it (its own cells taken in a swap, every grid full), the put back would leave it in its
    // grid with no cell (meta.ts putBackTo, `aside: null`), drawn nowhere while the anvil named it: it stays in the hand
    // (HOR-8939: a player's Tools of the Trade boots "vanished" in the Forge with a full inventory).
    const probe = apply(this.save, { kind: 'putBack', seed: 0 }, this.actionEnv());
    if (probe.ok && probe.done.aside === null) return this.hud.refuse(ANVIL_NO_ROOM);
    // Put back before the anvil names it: one still in the hand (online, behind a roll's seed) the anvil can't find.
    if (!this.putBack()) return;
    writeSave(this.save);
    this.onAnvil(held.item, refresh);
  }

  /**
   * Whether a sale goes on Charsi's anvil instead (HOR-6256): her Forge's page up, in the Forge's own window (the camp's,
   * TradeScope.only 'forge') and no other. The page's flag is the store's (`showing`), which no input log holds: left up
   * by a camp Forge window, a smith's sale mid-run would go on the anvil on the page and be sold in its replay (HOR-7816).
   * A player's honest Terror clear, refused and first put down to it, was the unlogged Buy Back (HOR-7877): the server's
   * save actions hold her sale and her buy back.
   */
  private atForge(): boolean {
    return this.forgeUp && this.trade?.only === 'forge';
  }

  /** `item` on Charsi's anvil where it lies (HOR-6256), or her refusal for gear the Forge doesn't take. */
  private onAnvil(item: Item, refresh: () => void) {
    if (!forgeable(item)) return this.hud.refuse(ANVIL_REFUSAL);
    if (this.anvil !== item.id) {
      this.autoTemperStop(true);
      this.autoTemperTargetsItem = null;
    }
    this.anvil = item.id;
    this.anvilFocus = true;
    itemSound(item.base);
    refresh();
  }

  /**
   * A try at Charsi's Forge (HOR-6256): a save action (saveActions.ts `forge`), offline as online (HOR-7493): offline it
   * rolls from this device's seed (Game.act), as every other save action does; online the account object rolls it.
   */
  private forgeTry(cls: ClassName, level: number, act: ForgeAct, refresh: () => void, tell?: (said: ForgeSaid) => void): Promise<ForgeSaid> {
    return this.forgeByAction(cls, level, act, refresh, tell);
  }

  /** What a try that was made did, said over the anvil, with its sounds: the line a temper raised, an upgrade, the rest. */
  private forgeSaid(cls: ClassName, level: number, act: ForgeAct, item: Item, outcome: NonNullable<Done['forge']>['outcome'], raised?: string): ForgeSaid {
    if (outcome === 'took' || outcome === 'upgraded') play('forge.took');
    if (act === 'hellforge') play('forge.hellforge');
    if (outcome === 'took') {
      const line = anvilView(item, 0, cls, level).lines.find((l) => l.key === raised);
      return { text: line ? `${TEMPER_TOOK} ${line.text}` : TEMPER_TOOK, color: 'gold', ...(raised && { line: raised }) };
    }
    if (outcome === 'upgraded') return { text: UPGRADED, color: 'gold' };
    // Undo (HOR-7782): the line it took the temper back from, as it reads now.
    if (outcome === 'undone') {
      const line = anvilView(item, 0, cls, level).lines.find((l) => l.key === raised);
      return { text: line ? `${TEMPER_UNDONE} ${line.text}` : TEMPER_UNDONE, color: 'white' };
    }
    return FORGE_SAID[outcome];
  }

  /**
   * The online Forge's answer for the try waiting for the server's seed (HOR-7092): its own once the seed is in, else
   * what ended the wait (the server's save put back over the copy, a try the sync no longer sends: forgeTrouble). One at
   * a time.
   */
  private forgeWaiting: ((said: ForgeSaid) => void) | null = null;
  /** What says over the anvil why the try waiting still waits (ForgeActions.act's `tell`, HOR-8683). */
  private forgeTell: ((said: ForgeSaid) => void) | null = null;

  /** The try waiting told `said`, the window's gear free again. */
  private forgeSettle(said: ForgeSaid) {
    const waiting = this.forgeWaiting;
    this.forgeWaiting = null;
    this.forgeTell = null;
    this.forgeBusy = false;
    waiting?.(said);
  }

  /**
   * Online trouble (the server out of reach, full, shut, or refusing this build) while a Forge try waits: `said` over the
   * anvil. While the sync still sends the try (`sent`, its roll waiting) the try stays out, its buttons greyed and the
   * window's gear held, and it lands once the server answers (HOR-8683). It was settled here, freeing the press: the
   * presses meanwhile did nothing, the temper landed later with nothing said, and the next press tempered again (five
   * players, 26 Nov to 2 Dec, had pressed again before the server answered). A try the sync no longer holds
   * (a refusal whose save couldn't be read again, a newer build's save) ends here with `said`.
   */
  private forgeTrouble(said: ForgeSaid, sent: boolean) {
    if (!this.forgeWaiting) return;
    if (sent && this.forgeTell) return this.forgeTell(said);
    this.forgeSettle(said);
  }

  /**
   * The copy made the server's save again while a Forge try waits. A try dropped with it ends: the item is the server's,
   * as a stale try's offline. One the sync still sends (`sent`, its roll waiting: the save loaded again because the copy
   * differed, HOR-9155) stays out, its buttons greyed and the window's gear held, and lands once the server answers. It
   * was settled here, freeing the press while the temper was still to go: it landed later, after the anvil said the
   * item was put back, and the next press tempered again.
   */
  private forgeReset(sent: boolean) {
    if (this.forgeWaiting && !sent) this.forgeSettle({ text: FORGE_STALE, color: 'gold' });
  }

  /**
   * A try at Charsi's Forge as a save action (saveActions.ts `forge`). Online (HOR-7092) the account object rolls it from
   * its own seed, never the device, so a page reloaded or a save put back rolls nothing again: a temper or the
   * Hellforge waits for the server's seed ('pending'), then runs again and commits it with the seed and stamp the server
   * applied (sync.ts); Clean and Upgrade draw nothing and go at once, the server checking them as any move. Offline
   * (HOR-7493) it commits at once with this device's seed (Game.act). The price is spent by the step itself.
   */
  private forgeByAction(cls: ClassName, level: number, act: ForgeAct, refresh: () => void, tell?: (said: ForgeSaid) => void): Promise<ForgeSaid> {
    // A try already out (HOR-8683): nothing tried.
    if (this.forgeWaiting) return Promise.resolve({ text: '', color: 'grey' });
    const id = this.anvil;
    const found = id ? anvilItem(this.save, cls, id) : null;
    if (!id || !found) return Promise.resolve({ text: ANVIL_EMPTY, color: 'grey' });
    // Another roll still waits (her window's stock as it opened): nothing tried, the press free again.
    if (onlineHere()?.sync.rolling) return Promise.resolve({ text: '', color: 'grey' });
    return new Promise((resolve) => {
      this.forgeWaiting = resolve;
      this.forgeTell = tell ?? null;
      this.forgeBusy = true;
      let first = true;
      const attempt = () => {
        const r = this.act({ kind: 'forge', cls, item: id, act }, attempt);
        // Her hammer as the try is made, as offline's after its checks: not for a refusal, nor again as the seed comes in.
        if (first && (r.ok || r.error === 'pending')) play('forge.temper');
        first = false;
        if (!r.ok && r.error === 'pending') return;
        const now = anvilItem(this.save, cls, id)?.item ?? found.item;
        refresh();
        this.forgeSettle(r.ok ? this.forgeSaid(cls, level, act, now, r.done.forge!.outcome, r.done.forge!.line) : this.forgeRefused(r.error, now, act));
      };
      attempt();
    });
  }

  /** A try the online Forge's step refused (saveActions.ts), said as offline's service's refusal is. */
  private forgeRefused(error: string, item: Item, act: ForgeAct): ForgeSaid {
    if (error === 'gone') return { text: ANVIL_EMPTY, color: 'grey' };
    if (error === 'essence') return { text: essenceShort(forgePrice(item, act) ?? 1), color: 'red' };
    if (error === 'forge:no_upgrade') return { text: upgradeRefusal(item) ?? FORGE_REFUSALS.no_upgrade, color: 'red' };
    const why = error.startsWith('forge:') ? (error.slice(6) as ForgeRefusal) : 'refused';
    // At or under the item's own cap (HOR-7782), which its words name.
    const cap = String(temperCap(itemCapLines(item)));
    if (why === 'full') return { text: TEMPER_STOPS_AT.replace('#', cap), color: 'red' };
    if (why === 'not_yet') return { text: HELLFORGE_NEEDS.replace('#', cap), color: 'red' };
    return { text: FORGE_REFUSALS[why] ?? FORGE_REFUSALS.refused, color: 'red' };
  }

  /** What the act boss (or Griswold) dropped round `at`, where it fell: the portal opens away from it (HOR-489). */
  private lootAround(at: Spot): Spot[] {
    const reach = 80;
    return this.world.pickups.filter((p) => !p.dead && p.kind !== 'xp' && SimMath.hypot(p.x - at.x, p.y - at.y) <= reach).map((p) => ({ x: p.x, y: p.y }));
  }

  /** What the hero sees round her, for the portal and the smith to stand in sight (actPortal.ts). */
  private sight() {
    const { player, view } = this.world;
    return { x: player.x, y: player.y, halfW: view.halfW, halfH: view.halfH };
  }

  /**
   * Draws Charsi's window again after a purchase, a sale or a change of gear, or coming back from the character screen:
   * her permanent upgrades, then her gear for the hero it's open for (HOR-123) and her gamble for it (HOR-173), each as
   * its scope has it.
   */
  private showTown() {
    const scope = this.trade;
    if (!scope) return;
    if (scope.only === 'akara' && scope.cls) return this.showAkaraTown(scope, scope.cls);
    this.state = 'town';
    const { save } = this;
    const { cls } = scope;
    if (cls) this.strayBack(cls);
    // The hero she trades with speaks for itself at a full inventory or gear it can't wear, whoever ran last.
    if (cls) loadVoice(cls);
    const upgrades: RankWareView[] = (scope.upgrades ? POWER_UP_IDS : []).map((id) => {
      // Past the maximum, a ware that has them sells ranks without end (HOR-380).
      const cost = nextRankCost(save, id);
      const def = POWER_UPS[id];
      // Resurrect isn't sold in Hardcore (HOR-3537): its row stays, its price in red, and says so.
      const shut = notInHardcore(save, id);
      // QoL suite #11: exact bulk prices for +5, +10 and everything the gold buys now.
      const bulk: BulkRankQuote = { five: ranksCost(save, id, 5), ten: ranksCost(save, id, 10), max: maxAffordableRanks(save, id) };
      return {
        name: def.name,
        // Energy's rate is her class's (HOR-5407): the hero she trades with's, else the classes' range.
        describe: (cls && def.describeFor?.(cls)) || def.describe,
        ...(def.note && { note: def.note }),
        rank: save.ranks[id] ?? 0,
        maxRank: def.maxRank,
        endless: endlessView(save, id, cls ?? undefined) ?? undefined,
        cost: cost ?? (shut ? powerUpCost(id, save.ranks[id] ?? 0) : 0),
        canBuy: cost !== null && save.gold >= cost,
        ...(shut && { refusal: NOT_IN_HARDCORE }),
        base: def.ware,
        icon: this.wareIcon(def.ware),
        bulk,
      };
    });
    const level = this.wareLevel(scope, cls);
    const gearWare = (item: Item, cost: number) => this.gearWare(item, cost, cls, level);
    // D2's Imbue (HOR-380): a white base she makes one of its uniques (HOR-5887), after her stock. Charsi's own: no other smith has it (HOR-489).
    const imbues = !!cls && (!scope.smith || smithWares(scope.smith).imbue);
    // What her window shows that isn't rolled yet is rolled as it opens, from an action's seed (HOR-7088); a redraw
    // with nothing missing sends none.
    // The Siege's stash chest (HOR-8700) shows none of it: nothing rolled, so no roll waits on the server mid-run, and none
    // of stockFor's own rolls goes into the copy.
    const stashOnly = !!scope.midRun && scope.only === 'stash';
    const shown = cls && !stashOnly && ({ cls, stock: true, imbue: imbues, gamble: true, akara: false } as const);
    // Online, a roll waits for the server's seed: the window draws again once it's in (HOR-7088), and meanwhile shows
    // none of what it rolls; stockFor and the rest would roll their own into the copy, which the server never rolled (in
    // a run, its next batch refused for it, HOR-7090).
    const rolling = !!shown && shopMissing(save, shown) && !this.act({ kind: 'shopShown', ...shown }, () => this.showTown()).ok;
    const stock = cls && !rolling && !stashOnly ? stockFor(save, cls) : [];
    const imbueBase = cls && imbues && !rolling && !stashOnly ? imbueFor(save, cls) : null;
    // A Horadric Malus in the hero's inventory pays for it (HOR-1636).
    const malus = !!cls && takeMalus(save, cls, false);
    const imbue: WareView | null =
      imbueBase && cls
        ? { ...gearWare(imbueBase, malus ? 0 : imbueCost(save, cls, imbueBase)), describe: malus ? 'The Horadric Malus pays for it' : 'Imbue it into a unique', imbue: true }
        : null;
    // Only the stock her page has room for beside her imbue (HOR-2537); her ranks have a page of their own (HOR-2608),
    // so her six always fit, and the rest would wait in her stock.
    // Gheed's Fortune in the hero's Charms window takes its share off (HOR-1367, vendorPrice).
    const shelf = fitStock(imbue ? [imbue] : [], stock.map((item) => gearWare(item, vendorPrice(save, cls, buyPrice(item)))));
    const wares = [...upgrades, ...shelf, ...(imbue ? [imbue] : [])];
    // Said on her panel while nothing else is (HOR-2411): players carried it to her and found nothing happened.
    const note = imbue && malus ? MALUS_NOTE : undefined;
    // Her gamble (HOR-173), priced at the hero's level.
    const clvl = cls ? gambleLevel(save, cls).clvl : 0;
    const offer = cls && !rolling && !stashOnly ? gambleFor(save, cls) : [];
    const gamble = offer.map((item) => gearWare(item, vendorPrice(save, cls, gamblePrice(item, clvl))));
    const refresh = () => this.showTown();
    const focus = this.anvilFocus;
    this.anvilFocus = false;
    const resurrectLine = scope.resurrects && cls ? this.resurrectLine(cls, refresh) : undefined;
    const again = scope.again;
    const bye = scope.keeper ? scope.keeper.farewell : farewell(scope.smith ?? 'charsi');
    // Online, a roll is answered 'pending' and its handler runs again once the server's seed is in (HOR-7088).
    const buy = (i: number, _all = false, count = 1) => {
          const ware = wares[i];
          // A tile the window no longer shows (HOR-8520: her Imbue pressed again while the next base waits for the server's
          // seed, the window empty) did nothing on the page, though its press was logged; nothing in the replay either.
          if (!ware?.canBuy) return;
          if (ware === imbue && cls) {
            // Charsi's Imbue: the unique (a rare, on a base with none, HOR-5887) goes into the hero's inventory and she shows another base.
            const r = this.act({ kind: 'imbue', cls }, () => buy(i));
            if (!r.ok) return;
            const item = r.done.item!;
            enterRun(this.world, item);
            itemSound(item.base);
            this.hud.banner(item.name, item.rarity);
            return refresh();
          }
          if (ware.item && cls) {
            // Into the hero's inventory, at its first free cell like a drop; she has one fewer.
            if (!this.act({ kind: 'buyStock', cls, item: ware.item.id }, () => buy(i)).ok) return;
            enterRun(this.world, ware.item);
          } else {
            const id = POWER_UP_IDS[i];
            const want = Number.isInteger(count) && count > 1 ? Math.min(count, MAX_BULK_RANKS) : 1;
            if (want < 1) return;
            const before = rankState(save, id);
            if (!this.act(want > 1 ? { kind: 'buyRank', id, count: want } : { kind: 'buyRank', id }).ok) return;
            // Baal's wares (HOR-1011): the run goes on past him, so what she buys counts for it too, not the next one alone.
            if (this.baalSlain) applyBoughtRank(save, id, before, this.world.player, this.build);
            // A ware for her mercenary (HOR-2544) goes on the run's merc at once too.
            if (this.baalSlain && POWER_UPS[id].merc) wareMerc(this.world, mercWares(save));
          }
          // D2's sound of the bought item landing in the inventory.
          itemSound(ware.base);
          refresh();
    };
    const gambleBuy = (i: number, all = false) => {
      const ware = gamble[i];
      if (!ware?.canBuy || !ware.item || !cls) return;
      // A Shift-, Ctrl-click or a finger's hold (HOR-8452): the same place gambled again till the bag or the gold gives out.
      if (all) return this.gambleAll(cls, i, refresh);
      // Rolled from the action's seed (HOR-7088), online the server's.
      const r = this.act({ kind: 'gamble', cls, item: ware.item.id }, () => gambleBuy(i));
      if (!r.ok) return;
      this.gambleGot(save, r.done.item!);
      refresh();
    };
    const reroll = () => {
      if (!cls) return;
      const r = this.act({ kind: 'rerollGamble', cls }, reroll);
      if (r.ok || r.error !== 'pending') refresh();
    };
    this.showTradeWindow(
      save.gold,
      wares,
      {
        buy,
        leave: () => {
          this.putBack();
          if (bye) play(bye);
          this.trade = null;
          scope.back();
        },
        leaveLabel: scope.leaveLabel,
        vendor: this.vendor(),
        again: again && {
          start: () => {
            this.putBack();
            if (bye) play(bye);
            this.trade = null;
            again();
          },
          text: `Another run as the ${this.kit.name}${this.onDifficulty()}`,
        },
        inventory: cls
          ? () => {
              this.putBack();
              this.openCharacter('town', cls);
            }
          : undefined,
        resurrect: resurrectLine,
        note,
        sold: this.buyBackPage(cls, level, refresh),
        busy: () => this.forgeBusy,
        // Charsi's Forge (HOR-6256): her menu's in the camp, the window her anvil alone.
        forge: cls && scope.only === 'forge' ? this.forgeActions(cls, level ?? 1, refresh) : undefined,
      },
      cls
        ? {
            // A smith's mid-run window shows the run's hero as she stands (HOR-489), with the stash all the same; the
            // camp's Charsi and Gheed keep none, its chest nothing but (HOR-1130).
            view: this.characterView(this.midRunWindow(scope), cls, !scope.only || scope.only === 'stash'),
            actions: this.whileForgeIdle(this.gearActions(cls, refresh, !scope.only || scope.only === 'stash')),
            startOn: scope.startOn,
            only: scope.only,
            ...(focus && { focus: 'store' as const }),
            gamble: {
              wares: gamble,
              // Once paid for, the base shown comes out magic, rare, set or unique, straight into the hero's inventory as in D2.
              buy: gambleBuy,
              revealed: this.gambled,
              // Other bases, free, as D2's change whenever his window opens again (HOR-2351).
              reroll,
            },
          }
        : null,
    );
  }

  /**
   * The level of the hero a trade window shows (characterView: the run's, or the camp's standing there; else the level
   * her next run starts at, HOR-4352), which the wares' per-level lines read at (HOR-2151). None for the menu's window.
   */
  private wareLevel(scope: TradeScope, cls: ClassName | null) {
    if (!cls) return undefined;
    const live = this.midRunWindow(scope) || (!!this.camp && this.world?.player.cls === cls);
    // Elsewhere between runs, the level her next run starts at (HOR-4352), as her own items read.
    return live ? this.world.player.level : nextHeroLevel(this.save, cls);
  }

  /**
   * Gear for sale to `cls` (null: the menu's window), a vendor's or a gamble's base, at `cost`: into the hero's inventory
   * if there's room for it.
   */
  private gearWare(item: Item, cost: number, cls: ClassName | null, level: number | undefined): WareView {
    const { save } = this;
    const room = roomFor(cls ? this.inventoryOf(cls) : [], item, INVENTORY) !== null;
    return {
      name: item.name,
      describe: '',
      rank: 0,
      maxRank: 1,
      cost,
      canBuy: room && save.gold >= cost,
      refusal: room ? undefined : 'You have no room for that',
      base: item.base,
      icon: itemIcon(this.art.items, item),
      item,
      cls: cls ?? undefined,
      level,
      // Whether the Uniques tab keeps one of a unique's name (HOR-3143), on its box.
      collection: collectionLine(save, item) ?? undefined,
    };
  }

  /**
   * What heroes sold to Charsi (HOR-261), the newest first: a page of her store between runs, at her price, and of
   * Akara's window (HOR-3298), the same list. In a hero's window it goes into that hero's inventory, as her stock does;
   * in the menu's, back to whoever sold it (or the stash).
   */
  private buyBackPage(cls: ClassName | null, level: number | undefined, refresh: () => void): TownActions['sold'] {
    const { save } = this;
    const sold = soldItems(save);
    const wares = sold.map((entry): WareView => {
      const cost = vendorPrice(save, cls, buyPrice(entry.item));
      const room = buybackRoom(save, entry, cls) !== null;
      const seller = ROSTER.find((r) => r.id === entry.cls)?.name ?? entry.cls;
      return {
        ...this.gearWare(entry.item, cost, cls, level),
        describe: cls ? (entry.cls === cls ? '' : `Sold by the ${seller}`) : `Back to the ${seller}`,
        canBuy: room && save.gold >= cost,
        refusal: room ? undefined : cls ? 'You have no room for that' : `No room for that with the ${seller} or in the stash`,
        // Whose it goes to: another class's gear reads in red.
        cls: cls ?? entry.cls,
      };
    });
    return {
      wares,
      buy: (i) => {
        const entry = sold[i];
        if (!entry || !wares[i].canBuy) return;
        const r = this.act({ kind: 'buyBack', buyer: cls, item: entry.item.id });
        if (!r.ok) return;
        itemSound(r.done.item!.base);
        refresh();
      },
    };
  }

  /**
   * Akara's window (HOR-3298, akaraWares.ts): her Healing, Antidote and Thawing Potions at 1,000 gold each, and to the
   * Sorceress her Mana Potion (HOR-5297), for the hero's next fresh run's belt, as many as her worn belt holds, each kind a column. Her Healing Potion is named by the
   * grade the hero's hardest difficulty drinks (the run's difficulty decides it as it's drunk, belt.ts boughtHealing).
   * Bought, one goes on her list at once with D2's sound of a potion put in the belt. While one of her Terror tiers on
   * offer shuts the belt, each potion says so in grey: bought, they wait in it undrunk.
   */
  private showAkaraTown(scope: TradeScope, cls: ClassName) {
    this.strayBack(cls);
    this.state = 'town';
    const { save } = this;
    const rows = beltRows(this.equippedOf(cls).belt?.base);
    // The camp's difficulty, the hardest she has open, as Akara's Search for Cain asks after (cainSearch.ts campSearch).
    const hardest = unlockedDifficulties(save, cls).at(-1) ?? 'normal';
    const healing = boughtHealing(hardest);
    // Her mana potion (HOR-5297), drunk as a found one is: named by the grade her hardest difficulty finds first.
    const mana = manaPotion(hardest, 0);
    const bought = boughtOf(save, cls);
    const shut = !!terrorOf(save, cls)?.offers.some((offer) => beltShut(offer.affixes));
    const found = this.art.items?.pickupIcons.potion;
    const sells = akaraPotionsFor(cls);
    const wares: WareView[] = sells.map((kind) => {
      const refusal = potionRefusal(save, cls, kind, rows);
      const picture = this.ui && kind !== 'mana' ? potionPicture(this.ui.manifest, kind, healing.name) : null;
      // Without her Healing Potion's own picture, a found one's, red already; her mana potion a found one's, or a found
      // healing potion's turned blue before an extraction has it.
      const ownMana = kind === 'mana' ? this.art.items?.pickupIcons.mana : undefined;
      const icon = kind === 'mana' ? (ownMana ?? found ?? null) : kind === 'healing' && picture?.filter && found ? found : picture ? { url: asset(picture.file), width: 28, height: 28 } : null;
      const filter = kind === 'mana' ? (ownMana ? undefined : 'hue-rotate(-120deg)') : icon === found ? undefined : picture?.filter;
      const notes = [...(kind === 'healing' ? [HEALING_GRADES] : []), ...(shut ? [BELT_SHUT_NOTE] : [])];
      const name = potionName(kind, healing, mana);
      const lines = kind === 'healing' ? [`Heals ${healing.life} Life`] : kind === 'mana' ? [`Restores ${mana.mana * POTION_MANA.sorceress} Mana`, MANA_RULE_LINE] : RESIST_POTIONS[kind].lines;
      return {
        name,
        describe: lines.join('\n'),
        ...(notes.length && { note: notes.join('\n') }),
        rank: 0,
        maxRank: 1,
        cost: POTION_PRICE,
        canBuy: !refusal,
        ...(refusal === 'room' && { refusal: NO_BELT_ROOM }),
        base: name,
        icon,
        potion: { bought: bought.filter((potion) => potion === kind).length, ...(filter && { filter }) },
      };
    });
    // Her caster weapons (HOR-3298), her gear page, at Charsi's prices, Gheed's Fortune off them too (vendorPrice).
    const level = this.wareLevel(scope, cls);
    // Rolled as her window first shows them, from an action's seed (HOR-7088).
    const shown = { cls, stock: false, imbue: false, gamble: false, akara: true } as const;
    // Online, none till the server's seed is in, as Charsi's (showTown).
    const rolling = shopMissing(save, shown) && !this.act({ kind: 'shopShown', ...shown }, () => this.showTown()).ok;
    const stock = rolling ? [] : akaraStockFor(save, cls);
    wares.push(...stock.map((item) => this.gearWare(item, vendorPrice(save, cls, buyPrice(item)), cls, level)));
    const refresh = () => this.showTown();
    // Refill Belt (QoL suite #7): buys the missing part of the remembered mix, gold short or belt full, with one sound.
    const refill = () => {
      const result = this.refillBelt(cls, refill);
      if (result.bought) play('drop.potion');
      refresh();
    };
    // Online, a roll is answered 'pending' and runs again once the server's seed is in (HOR-7088).
    const buy = (i: number) => {
      const ware = wares[i];
      if (!ware?.canBuy) return;
      if (ware.item) {
        // Into the hero's inventory, at its first free cell like a drop; she has one fewer.
        if (!this.act({ kind: 'buyAkara', cls, item: ware.item.id }, () => buy(i)).ok) return;
        enterRun(this.world, ware.item);
        itemSound(ware.item.base);
        return refresh();
      }
      const kind = sells[i];
      if (!kind || !this.act({ kind: 'buyPotion', cls, potion: kind }, () => buy(i)).ok) return;
      saveBeltMix(cls, boughtOf(this.save, cls));
      play('drop.potion');
      refresh();
    };
    this.showTradeWindow(
      save.gold,
      wares,
      {
        buy,
        leave: () => {
          this.putBack();
          this.trade = null;
          scope.back();
        },
        leaveLabel: scope.leaveLabel,
        vendor: this.vendor(),
        inventory: () => {
          this.putBack();
          this.openCharacter('town', cls);
        },
        // Charsi's Buy Back list (HOR-261), a page of Akara's window too.
        sold: this.buyBackPage(cls, level, refresh),
        note: boughtLine(bought, rows * BELT_COLUMNS) ?? undefined,
      },
      {
        view: this.characterView(false, cls, false),
        actions: this.gearActions(cls, refresh, false),
        startOn: scope.startOn,
        only: 'akara',
        gamble: { wares: [], buy: () => {}, revealed: null },
        refill: {
          on: beltAutoRefill(),
          run: refill,
          toggle: () => {
            setBeltAutoRefill(!beltAutoRefill());
            refresh();
          },
          ...(() => {
            const rows = beltRows(this.equippedOf(cls).belt?.base);
            const missing = missingForRefill(boughtOf(save, cls), loadBeltMix(cls), rows, cls);
            if (!missing.length) return { reason: 'Your belt already holds your mix' };
            if (save.gold < POTION_PRICE) return { reason: 'Not enough gold' };
            return {};
          })(),
        },
      },
    );
  }

  /**
   * Akara's Refill Belt (QoL suite #7): buys the potions `missingForRefill` says the remembered mix lacks, in order,
   * stopping when gold runs short, at most 16 (under online's 64-action batch). `again` reruns the purchase when an
   * online roll answers 'pending'.
   */
  private refillBelt(cls: ClassName, again?: () => void): { bought: number; spent: number } {
    const rows = beltRows(this.equippedOf(cls).belt?.base);
    const missing = missingForRefill(boughtOf(this.save, cls), loadBeltMix(cls), rows, cls);
    const before = this.save.gold;
    let bought = 0;
    for (const potion of missing.slice(0, 16)) {
      if (this.save.gold < POTION_PRICE) break;
      if (!this.act({ kind: 'buyPotion', cls, potion }, again).ok) break;
      bought++;
    }
    return { bought, spent: before - this.save.gold };
  }

  /** Akara's automatic refill on coming back to camp (QoL suite #7), with a brief notice of what it cost. */
  private autoRefillBelt(cls: ClassName) {
    const run = () => {
      const result = this.refillBelt(cls, run);
      if (result.bought) play('drop.potion');
      if (result.spent > 0) this.hud.banner(`Akara refilled your belt (${wholeNumber(result.spent)} gold)`, 'normal', { key: 'belt-refill', ms: 4000 });
    };
    run();
  }

  /** A ware's D2 inventory art: its base's from items.json, a floor pickup's, or the UI's gold pile, rejuvenation and charm. */
  private wareIcon(base: string): ItemIcon | null {
    const look = this.art.items?.icons[base]?.[0] ?? (PICKUP_WARES[base] && this.art.items?.pickupIcons[PICKUP_WARES[base]]);
    if (look) return look;
    const file = UI_WARES[base] && this.ui?.manifest.itemIcons[UI_WARES[base]];
    return file ? { url: asset(file), width: 28, height: 28 } : null;
  }

  /** The pictures an item shows in the grids (itemWarm.ts), or null before the item art is in. */
  private warmArt(): WarmArt | null {
    const items = this.art.items;
    return items && { icon: (item) => itemIcon(items, item), socket: socketIcon(items), rune: (rune) => runeIcon(items, rune) };
  }

  /**
   * The hero's items made ready for her screens (HOR-7961, itemWarm.ts): what she wears and carries, her weapon set put
   * away, her Charms window, her mercenary's gear and Charsi's, Gheed's and Akara's wares for her, and the upgrades'
   * pictures and the interface's potions; in the camp (`camp`) her stash's tabs too, beside her inventory in Charsi's window. Their pictures load now and their checks run in idle
   * time, so neither waits for the inventory or a window to open.
   */
  private warmHero(camp = false) {
    const cls = this.kit.id;
    const save = this.save;
    const merc = activeMerc(save, cls);
    itemWarmer.warm(
      [
        ...Object.values(this.equippedOf(cls)),
        ...this.inventoryOf(cls),
        ...Object.values(putAway(save, cls)),
        ...(save.charmsByClass?.[cls] ?? []),
        ...(merc ? gearOf(merc.record) : []),
        ...(save.stockByClass?.[cls] ?? []),
        ...(save.gambleByClass?.[cls] ?? []),
        ...(save.akaraByClass?.[cls] ?? []),
        ...(camp ? STASH_TABS.flatMap((tab) => save.stashTabs?.[tab === 'personal' ? cls : tab] ?? []) : []),
      ],
      this.warmArt(),
    );
    // Her upgrades' pictures on Charsi's and a smith's first page, and the potions' and scrolls'.
    for (const id of POWER_UP_IDS) {
      const icon = this.wareIcon(POWER_UPS[id].ware);
      if (icon) itemWarmer.hold(icon.url);
    }
    for (const icon of Object.values(this.art.items?.pickupIcons ?? {})) itemWarmer.hold(icon.url);
    // The interface's own ware art: Akara's potions, Charsi's gold pile and rejuvenation (ui.ts potionPicture, UI_WARES).
    for (const file of Object.values(this.ui?.manifest.itemIcons ?? {})) if (file) itemWarmer.hold(asset(file));
  }

  /**
   * Picks gear up into the hero's own saved inventory, so it survives the run even if you die; another hero's finds go
   * to the stash at Charsi's between runs (HOR-145).
   */
  private carry(item: Item) {
    // A Pandemonium key or organ (HOR-6157, pandemonium.ts): into the save's counts, every hero's, no cell; a find of
    // the chase ledger's.
    const code = takePandemonium(this.save, item);
    if (code) {
      writeSave(this.save);
      this.hud.banner(tr(takenLine(this.save, code)), 'unique');
      return true;
    }
    // An essence (HOR-8315, essences.ts): into the save's count, every hero's, no cell, onto a stack of its kind first
    // as a D2 pickup joins one.
    if (intoCount(this.save, item)) {
      writeSave(this.save);
      return true;
    }
    const carried = this.inventoryOf(this.world.player.cls);
    // A stackable find (the Horadric Codex as the essences) joins its stacks with room first: whole, it is saved and
    // done; a remainder still needs a cell as before.
    const announce = () => {
      if (item.rarity === 'rare' || item.rarity === 'set' || item.rarity === 'runeword' || item.rarity === 'unique') this.hud.banner(trItem(item.name, item.rarity, item.base), item.rarity);
    };
    if (isStackable(item)) {
      const before = stackCount(item);
      const left = fillStacks(carried, item);
      if (left < before) {
        writeSave(this.save);
        if (left === 0) {
          announce();
          return true;
        }
      }
    }
    const cell = roomFor(carried, item, INVENTORY);
    if (!cell) return false;
    put(carried, item, cell);
    enterRun(this.world, item);
    itemWarmer.warm([item], this.warmArt());
    const hint = inventoryHintDue(this.save, item, this.world.player.cls);
    writeSave(this.save);
    announce();
    // The first gear a new player could wear: one line pointing to the inventory, once a save (HOR-413).
    if (hint) this.hud.hintInventory();
    return true;
  }

  /**
   * What the save's LOOT FILTER (HOR-1641, lootFilter.ts) does with gear on the floor the hero didn't drop: picks it up,
   * hides it or sells it, by its rarity, its kind and whether it's her class's (items.ts suitsClass); a unique or a set
   * item by whether one of its name is already kept in the stash's Uniques tab (HOR-3090, uniquesTab.ts keptOne), and
   * for BETTER ONLY whether it rolls higher than that copy or is a Torch of another class (HOR-3339, HOR-7038, keepsTwin), and for ETHEREAL ONLY whether it's
   * ethereal (HOR-6684, items.ts isEthereal). An online run notes each decision on a unique, a set item or a runeword, with
   * the tab's copy it was measured against (HOR-8711, OnlineRun.judged): no replay reads it.
   */
  private loot(item: Item): LootAction {
    // The balance harness's AUTO SELL (?autosell, dev builds only) over the save's filter.
    const filter = (import.meta.env.DEV ? fromAutoSell(DEBUG.autoSell) : undefined) ?? this.save.lootFilter;
    if (!filtering(filter)) return 'pick';
    const kept = keptCopy(this.save, item);
    // ROLL QUALITY and ETHEREAL UPGRADE (QoL #13) are read only where a filter sets them, so an ordinary filter pays nothing.
    const rollPct = filter!.rollMin !== undefined && (item.rarity === 'unique' || item.rarity === 'set' || item.rarity === 'runeword') ? rollPerfection(item) : null;
    const ethUpgradeMatch = filter!.ethUpgrade === true ? isEthUpgrade(this.save, item) : false;
    const action = lootAction(filter!, item, suitsClass(item, this.world.player.cls), !!kept, keepsTwin(this.save, item), isEthereal(item), rollPct, ethUpgradeMatch);
    // A replay's stand-in run has no such note (tools/replay/play.ts standInRun): nothing plays by it.
    if (uniqueSlot(item)) this.onlineRun?.judged?.(item, kept?.id ?? null, action);
    return action;
  }

  /**
   * The LOOT FILTER changed (HOR-1641), or the stash's Uniques tab did (HOR-3143): the gear on the floor of a run is
   * looked at again (pickups.ts refilterFloor), IN MY COLLECTION's twins and the names' markers among it.
   */
  refilter() {
    if (this.world) refilterFloor(this.world);
  }

  /**
   * AUTO SELL's sale (HOR-1265, autoSell.ts), for gear the LOOT FILTER sells (HOR-1641) that she walks onto: it goes to
   * Charsi at once for her price, onto her Buy Back page as a sale at her window does, and its gold is the run's (meta.ts
   * soldOff), with D2's gold sound and one line for a burst of sales. Not written here: the run's gold banks it, as the
   * run ends or the page hides (runSave.ts RunGold).
   */
  private autoSell(item: Item) {
    const cls = this.world.player.cls;
    // A Stone of Jordan sold may call the Clone (HOR-406).
    const price = soldOff(this.save, cls, item);
    this.world.gold += price;
    const sale = this.sales.add(trItem(item.name, item.rarity, item.base), price, performance.now());
    if (sale.sound) itemSound('Gold');
    this.hud.note(sale.text, { key: 'auto-sell' });
    this.sojSale(cls, item, sojSold(this.save, cls, item));
  }

  /**
   * The lines for an item `cls` sold (sojLines): a Stone of Jordan's D2 lines as it counts (clone.ts sojSold), or, sold
   * with no Terror tier open, the one line saying it counted for nothing (sojUncounted, HOR-9525).
   */
  private sojSale(cls: ClassName, item: Item, soj: string[] | null | undefined) {
    this.sojLines(soj ?? sojUncounted(this.save, cls, item));
  }

  /**
   * D2's lines as a Stone of Jordan sold calls the Diablo Clone or counts (HOR-406, clone.ts sojSold), in its gold. Held
   * till no window hides the HUD (tick): sold at Charsi's, they ran out behind her window and were never seen (the
   * owner, 4 Nov: "Fix to show after dialog close"). A Stone sold meanwhile counts on in the same lines.
   */
  private sojLines(lines: string[] | null) {
    if (!lines) return;
    writeSave(this.save);
    const calls = !!this.heldSojLines?.includes(WALKS_LINE) || lines.includes(WALKS_LINE);
    this.heldSojLines = calls && !lines.includes(WALKS_LINE) ? [...lines, WALKS_LINE] : lines;
    if (calls) loadSounds((key) => key === 'diablo.yell');
  }

  /**
   * The held lines on the HUD once no window hides it (tick): back in the camp, or a second into a run, past the act's
   * card (introduceAct clears the notices for it); and Diablo's roar (D2's own) as they say he walks the earth.
   */
  private releaseSojLines() {
    const lines = this.heldSojLines;
    if (!lines || this.trade) return;
    if (!(this.state === 'camp' || (this.state === 'playing' && this.world.time - this.world.actStart >= 1))) return;
    this.heldSojLines = null;
    lines.forEach((line, i) => this.hud.banner(line, 'unique', { key: `soj-${i}` }));
    if (lines.includes(WALKS_LINE)) play('diablo.yell');
  }

  /**
   * The Diablo Clone has come into the tier (HOR-406): the Stone of Jordan that called him is spent in this run on the
   * chase ledger (chase.ts), the first run he comes in only, however many he's fought in (chaseSpent's once, HOR-6641).
   */
  private cloneCame() {
    const clone = this.world.clone;
    // ?clone's (a dev build's) has no Stone to spend.
    if (!clone?.soj) return;
    chaseSpent(this.save, clone.soj, 'soj', this.tierRunId());
    writeSave(this.save);
  }

  /** A gambled item into the run (HOR-173): a Stone of Jordan found as it comes (HOR-406), shown in Gheed's window, its sound. */
  private gambleGot(save: Save, item: Item) {
    enterRun(this.world, item);
    // A Stone of Jordan gambled is found as it comes, for the next run's record (HOR-406).
    if (isSoj(item)) writeSave(save);
    this.gambled = item;
    itemSound(item.base);
  }

  /**
   * Gheed's gamble in bulk (HOR-8452: "there's no way to fill the inventory with one click, or one ctrl+click when
   * gambling?", Discord, 26 Nov): her offer's place `i` gambled again and again, each an ordinary `gamble` action with a
   * roll of its own (the server's online, HOR-7088), till one is refused: no room in the bag for the next, too little
   * gold, or her window closed. Each asks only once the one before is in: online a roll answers 'pending' and this runs
   * again from its handler once the server's seed is in (sync.ts), so the next is asked from there, as a replay's marked
   * wait runs it (Game.ts replayMarked), and the page, the server and the replay take the same gambles in the same order.
   * The place keeps its base (meta.ts gambleOn), each time a new id, so it's read from the save at each step.
   */
  private gambleAll(cls: ClassName, i: number, refresh: () => void) {
    const save = this.save;
    let got = 0;
    for (;;) {
      const offered = save.gambleByClass[cls]?.[i];
      if (!offered) break;
      const r = this.act({ kind: 'gamble', cls, item: offered.id }, () => this.gambleAll(cls, i, refresh));
      if (!r.ok) {
        // The bag full stops it: the hero's "I can't carry any more", once, after any it bought (HOR-177).
        if (r.error === 'room') this.inventoryFull(cls, () => undefined);
        break;
      }
      this.gambleGot(save, r.done.item!);
      got++;
      // Her window left while a roll waited: that one is in, and nothing more is asked.
      if (this.trade?.cls !== cls) break;
    }
    if (got) refresh();
  }

  /**
   * Uber Tristram's three have all fallen to her (HOR-6185, uberTristram.ts): as QuestsFX.cpp QUESTSFX_UberPrimeEvil drops
   * them, the Hellfire Torch (cm2) and a Standard of Heroes for each player where the last fell, the Torch a find on the
   * chase ledger.
   */
  private primesFell(x: number, y: number) {
    const world = this.world;
    const torch = makeUberCharm('Hellfire Torch', MAX_ITEM_LEVEL);
    layItem(world, torch, x, y, false, 'finale');
    layItem(world, standardItem(), x + 24, y + 6, false, 'finale');
    writeSave(this.save);
  }

  /**
   * The Diablo Clone fell to her (HOR-406): Annihilus where he stood, every time (treasureclassex.txt ROP (H)), found on
   * the chase ledger, and he waits on her no more.
   */
  private cloneFell(x: number, y: number) {
    const world = this.world;
    const annihilus = makeUberCharm('Annihilus', MAX_ITEM_LEVEL);
    layItem(world, annihilus, x, y, false, 'clone');
    cloneSlain(this.save, this.kit.id);
    if (world.clone) delete world.clone;
    writeSave(this.save);
  }

  /**
   * The full inventory's banner and the hero's "I can't carry any more", for gear she stepped onto or clicked that has
   * no room (pickups.ts, HOR-998): once each time, as D2's hero says it at each try, and at most one every
   * INVENTORY_FULL_COOLDOWN, so a pile walked over doesn't stack them. False when the cooldown held it back. On the run's
   * clock (HOR-7085): whether it was said decides whether she keeps on to the item, which the simulation plays.
   */
  private tellFull() {
    const last = this.lastInventoryFull;
    if (last?.world === this.world && (this.world.time - last.at) * 1000 <= INVENTORY_FULL_COOLDOWN) return false;
    this.lastInventoryFull = { world: this.world, at: this.world.time };
    // A touch screen has no C key: its Character button opens the inventory (HOR-214).
    this.hud.note(TOUCH ? 'Your inventory is full (tap Character to make room)' : 'Your inventory is full (C to make room)');
    speak(this.world.player.cls, 'inventoryFull');
    return true;
  }

  /**
   * The D2 inventory panel: paper doll plus grid, of the class playing or (from Charsi's) the hero she's trading with.
   * Pauses the run; from town it returns to the shop.
   */
  private openCharacter(returnTo: 'playing' | 'town' | 'camp', cls: ClassName = this.kit.id) {
    this.strayBack(cls);
    this.state = 'character';
    this.characterReturn = returnTo;
    this.characterOf = { cls, redraw: () => this.openCharacter(returnTo, cls) };
    this.mercOpen = false;
    if (!this.save.inventoryHinted) {
      inventoryFound(this.save);
      writeSave(this.save);
    }
    this.hud.inventoryFound();
    // From a smith's window mid-run (HOR-489) it's the run's hero, with the stash a smith keeps.
    const inRun = returnTo === 'playing' || this.midRunWindow(this.trade);
    this.showCharacter(this.characterView(inRun, cls, returnTo === 'town'), {
      ...this.gearActions(cls, () => this.openCharacter(returnTo, cls), returnTo === 'town'),
      // Tyrael's wings, once they're the save's (HOR-3194): on or off for this hero, a cosmetic only.
      ...(wingsGranted(this.save) && {
        wearWings: (on: boolean) => {
          // In the camp a save action (HOR-7599, saveActions.ts wearWings); in a run the run's, its batches carry it.
          if (inRun) {
            wearWings(this.save, cls, on);
            writeSave(this.save);
          } else this.act({ kind: 'wearWings', cls, on });
          this.openCharacter(returnTo, cls);
        },
      }),
      close: () => {
        this.putBack();
        // A Tome not read yet stays in the inventory.
        this.tomeRead = null;
        if (returnTo === 'town') this.showTown();
        else this.state = returnTo;
      },
    });
  }

  /**
   * O, the pad's RT and D2's Party button (HOR-1682): the mercenary's panel, in a run and in the camp. In place of the
   * character screen or the Quest Log (HOR-2113), as D2's left panels replace each other; his panel shuts on O itself
   * (hud.ts showCharacter).
   */
  private toggleMerc() {
    if (this.mercOpen) return this.hud.closeCharacter();
    if (this.mercOf(this.kit.id)) this.shutLeft();
    if (this.state === 'playing') this.openMerc('playing');
    else if (this.state === 'camp' && !this.swapping) this.openMerc('camp');
  }

  /** The mercenary fighting for `cls` (Save.mercs, hire.ts activeMerc), of a type built; null with none. */
  private mercOf(cls: ClassName) {
    const merc = activeMerc(this.save, cls);
    return merc && BUILT.includes(merc.type) ? merc : null;
  }

  /**
   * `cls`'s mercenary as his panel reads him, at the difficulty's resistances: in a run at his level and life there, in
   * the camp at the level he'd fight at with its hero; null with none.
   */
  private mercViewOf(cls: ClassName): MercView | null {
    const merc = this.mercOf(cls);
    const info = merc && this.hirelings?.types[merc.type];
    if (!merc || !info) return null;
    const inRun = !this.camp && this.world ? runMerc(this.world) : null;
    const level = inRun?.type === merc.type ? inRun.player.level : this.campMercLevel(merc.type);
    // His pool, as his portrait reads it (HOR-2125), and his blow as it lands (HOR-2224): the run's body, or between runs
    // the one the run will bring on its difficulty.
    const world = inRun ? this.world : null;
    const stage = { difficulty: this.difficulty };
    // Charsi's wares for him (HOR-2544): his life in the pool, his Defense and resistances in the rows.
    const wares = mercWares(this.save);
    const pool = mercLife(world, merc.type, level, { ...merc.record, wares }, stage);
    const blow = mercBlowOf(world, merc.type, level, { ...merc.record, wares }, stage);
    // What his gear's procs cast on him adds to his resistances while it runs (HOR-4479: Treachery's Fade).
    const cast: Partial<Record<Element, number>> = inRun?.type === merc.type ? mercBodyResist(inRun.player) : {};
    // What his kind adds (HOR-9101: the Frost Grump's own cold and Cyclone Armor), as his body has it.
    for (const [element, value] of Object.entries(mercOwnResistOf(world, merc.type, level, { ...merc.record, wares }, stage)) as [Element, number][]) cast[element] = (cast[element] ?? 0) + value;
    return mercRows(merc.type, info, merc.record, level, DIFFICULTY[this.difficulty].resistPenalty, pool, this.pickOffsets(merc.type), blow, wares, cast);
  }

  /** Each pick's knob past its curve for `type`, as he fights with it: the Desert Mercenary's auras' (HOR-1686). */
  private pickOffsets(type: MercType): Partial<Record<string, number>> {
    return type === 'desert' ? AURA_OFFSET : {};
  }

  /** His gear for the hand (HOR-1682): his doll and its rules at his Strength and Dexterity, and a change kept. */
  private mercGear(cls: ClassName): OwnerGear | null {
    const merc = this.mercOf(cls);
    const view = this.mercViewOf(cls);
    if (!merc || !view) return null;
    const worn = (merc.record.worn ??= {}) as Equipped;
    return {
      doll: mercDoll(mercOwner(merc.type), merc.type, worn, view.base),
      worn,
      change: (mutate) => {
        mutate();
        // His gear changed: an edited save checked again, legit once nothing worn fails (HOR-2926).
        legitAgain(this.save);
        writeSave(this.save);
        this.afterGear(cls, mercOwner(merc.type));
      },
    };
  }

  /**
   * D2's hireling panel (HOR-1682): his NpcInv, his slots and picks, beside the hero's inventory. Pauses the run as the
   * character screen does; his picks change only in the camp.
   */
  private openMerc(returnTo: 'playing' | 'camp') {
    const cls = this.kit.id;
    const merc = this.mercOf(cls);
    const view = this.mercViewOf(cls);
    const gear = this.mercGear(cls);
    const info = merc && this.hirelings?.types[merc.type];
    if (!merc || !view || !gear || !info) return;
    this.strayBack(cls);
    // In the Quest Log's place (HOR-2113): the left panel is his.
    this.hud.closeQuestLog();
    this.state = 'character';
    this.characterReturn = returnTo;
    this.mercOpen = true;
    const refresh = () => this.openMerc(returnTo);
    // Her inventory and paper doll beside his panel are hers: W and the I / II tabs swap her set here and draw the panel
    // again (HOR-7876), never the character screen she had open last.
    this.characterOf = { cls, redraw: refresh };
    const choose = (slot: number, id: MercView['picks'][number]['id']) => {
      if (this.act({ kind: 'mercPick', cls, slot, pick: id }).ok) refresh();
    };
    const hero = { ...this.characterView(returnTo === 'playing', cls, false), wearer: mercWearer(gear.worn, view.base) };
    this.showCharacter(
      hero,
      {
        ...this.gearActions(cls, refresh, false),
        close: () => {
          this.putBack();
          this.mercOpen = false;
          this.state = returnTo;
        },
      },
      {
        panel: {
          merc: view,
          heroLevel: this.world?.player.level ?? 1,
          experience: this.xp,
          next: xpForLevel(this.level),
          pool: MERC_POOL[merc.type],
          canPick: (slot, id) => canPick(merc.type, merc.record.picks as typeof id[], slot, id),
          levelOf: (id) => mercPick(info, merc.type, id, view.level, this.pickOffsets(merc.type)[id]),
          choose: returnTo === 'camp' ? choose : null,
        },
        doll: { doll: gear.doll, equipped: gear.worn, level: view.level, actions: this.gearActions(cls, refresh, false, gear) },
      },
    );
  }

  /** What a press of gear set `index` did (HOR-8608): its first line on the character screen, the rest as notes. */
  private gearSetSaid(index: number, did: Parameters<typeof gearSetLines>[1]) {
    const [first, ...rest] = gearSetLines(index + 1, did, (cls) => kitFor(cls)?.name ?? cls);
    this.hud.charLine(first);
    for (const line of rest) this.hud.banner(line, 'normal');
  }

  /** `cls`'s own gear, the hero's paper doll: a change re-dresses her (changeGear). */
  private ownGear(cls: ClassName): OwnerGear {
    return { doll: heroDoll(cls), worn: this.equippedOf(cls), change: (mutate) => this.changeGear(cls, mutate) };
  }

  /**
   * Equipping, taking off and selling for `cls`, on the character screen and in Charsi's window, and between runs
   * (`stash`) moving gear to and from the stash; `refresh` redraws it. The hand (HOR-181) picks an item up off a grid
   * or the paper doll and puts it down on a grid's cells, in a slot, or on Charsi's panel to sell it. The slots are
   * `gear`'s (HOR-1690): the hero's own by default, or another doll's beside her inventory (the merc's, HOR-179).
   */
  private gearActions(cls: ClassName, refresh: () => void, stash = false, gear: OwnerGear = this.ownGear(cls)): CharacterActions {
    const save = this.save;
    const { doll, worn: equipped } = gear;
    const owner = doll.owner;
    // Each move is an action (HOR-7088, saveActions.ts): the rules and the save's change are its step; the sounds, the
    // lines and the redraw stay here, by what it did or why it was refused.
    // The item in hand put down on the Uniques tab (HOR-846): into its place. A twin of one kept there stays in the
    // hand, as Ctrl-click refuses it (HOR-3135): a swap put the kept one in the hand unseen, and closing the stash
    // put it in the inventory or a stash tab, read as lost.
    const keepHeld = () => {
      const r = this.act({ kind: 'keepHeld', cls });
      if (!r.ok) return r.error === 'unique' ? this.refuseUnique(cls) : r.error === 'twin' ? this.refuseTwin(cls) : undefined;
      // A twin that rolls better swaps in (HOR-3896, HOR-3828), and the kept one comes up into the hand, said so,
      // to go back where the twin came from: never put down unseen (HOR-3135). Any other twin is refused.
      this.landed(r.done.item!);
      if (r.done.swapped === 'hand') this.hud.charLine(SWAPPED_TO_HAND);
      refresh();
    };
    return {
      // Larzuk's Essence off its count beside the keys (HOR-8315): one into the hand to use.
      liftEssence: (stack) => this.liftToUse(cls, stack, stash, refresh),
      // QoL suite #11: sort or compact a grid (inventory, Charms window or a stash tab), through its save action.
      sortGrid: (grid: GridName, mode: SortMode) => {
        const r = this.act({ kind: 'sortGrid', cls, grid, mode });
        if (!r.ok) return;
        refresh();
      },
      // Right-click (a finger's hold): on from the inventory or a tab of the stash, and what comes off goes where it lay.
      equip: (item, at) => {
        // A quest item is used, not worn (HOR-1636).
        if (isQuestItem(item)) return this.useQuest(cls, item, refresh);
        // A charm goes into the Charms window, or out of it into the inventory (HOR-1367), as gear goes on and off.
        if (isCharm(item)) return this.moveCharm(cls, item, stash, refresh);
        // Larzuk's Essence is used (HOR-4663): one comes off the stack into the hand, as D2's tome turns the cursor.
        // Charsi's Burning Essence of Terror is spent at her Forge alone (HOR-6256): a right-click does nothing.
        if (isEssence(item)) return isLarzuk(item) ? this.liftToUse(cls, item, stash, refresh) : undefined;
        // A jewel is worn by no one (HOR-6142): it goes into a socket, put down on the item.
        if (isJewel(item)) return;
        // Off the Uniques tab (HOR-846), what comes off goes into the inventory.
        const kept = stash && isKept(save, item);
        const r = this.act({ kind: 'equip', cls, owner, item: item.id, ...(at && { slot: at }), stash });
        if (!r.ok) {
          if (r.error === 'wear') return this.refuseWear(cls, item, stash, owner);
          if (r.error === 'swapRoom') return this.inventoryFull(cls, () => this.hud.banner('No room to swap that', 'normal'));
          return;
        }
        itemSound(item.base);
        if (kept) this.refilter();
        refresh();
      },
      unequip: (slot) => {
        const item = equipped[slot];
        if (!item) return;
        const r = this.act({ kind: 'unequip', cls, owner, slot });
        if (!r.ok) return r.error === 'full' ? this.inventoryFull(cls, () => this.hud.note('Your inventory is full')) : undefined;
        itemSound(item.base);
        refresh();
      },
      // The stash's gear sets (HOR-8608, gearSets.ts), in the camp alone: a smith's mid-run window has its stash too,
      // and a set put on there would be a move no run's replay makes.
      ...(stash && this.camp && {
        wearGearSet: (index: number) => {
          const r = this.act({ kind: 'wearGearSet', cls, index });
          if (!r.ok) return r.error === 'tabRoom' ? this.hud.refuse(GEAR_SET_NO_ROOM) : undefined;
          const did = r.done.gearSet;
          this.gearSetSaid(index, did && !('saved' in did) && (did.moved || did.off || did.missing) ? did : 'same');
          const worn = Object.values(this.equippedOf(cls))[0];
          if (worn && !r.done.same) itemSound(worn.base);
          refresh();
        },
        saveGearSet: (index: number) => {
          const r = this.act({ kind: 'saveGearSet', cls, index });
          if (!r.ok || !r.done.gearSet || !('saved' in r.done.gearSet)) return;
          this.gearSetSaid(index, r.done.gearSet);
          refresh();
        },
      }),
      // D2's stash, where a hero leaves what another can use (HOR-145): a Ctrl-click moves an item across, if there's room,
      // into the tab open, as D2R's does (HOR-405).
      ...(stash && {
        toStash: (item: Item) => {
          // The Uniques tab (HOR-846) takes a unique whose place is free; a twin that rolls better swaps in, the kept one
          // taking its cell (HOR-3896); any other is refused. A quest item is the hero's own: her personal tab only
          // (HOR-1636; the Codex is anyone's, HOR-2581). Larzuk's Essence joins a stack there with room first (HOR-4663).
          const r = this.act({ kind: 'toStash', cls, item: item.id, page: this.openStashTab(cls) });
          if (!r.ok) {
            if (r.error === 'better') return this.swapIn(cls, item, refresh);
            if (r.error === 'unique') return this.refuseUnique(cls);
            if (r.error === 'twin') return this.refuseTwin(cls);
            if (r.error === 'bound') return this.refuseBound(cls);
            if (r.error === 'jewels') return this.hud.refuse(GEMS_TAB_NOTE);
            if (r.error === 'tabRoom') return this.hud.refuse('No room in this tab');
            return;
          }
          this.landed(item);
          refresh();
        },
        fromStash: (item: Item) => {
          // Larzuk's Essence joins a stack in the inventory with room first (HOR-4663).
          const r = this.act({ kind: 'fromStash', cls, item: item.id });
          if (!r.ok) return r.error === 'full' ? this.inventoryFull(cls, () => this.hud.refuse('Your inventory is full')) : undefined;
          this.landed(item);
          refresh();
        },
        // D2R's tabs along the stash's top (HOR-405): another opens, an item in hand or not.
        openStashTab: (tab: StashPage) => {
          this.stashTab = tab;
          refresh();
        },
        keepHeld,
        // The stash's Collect button (HOR-3896): every unique, set item and runeword the Uniques tab lacks, from the
        // inventory alone (HOR-8407), into its place, whichever tab is open; how many went in. The Uniques tab
        // opens on them (HOR-4615): left on a shared tab, emptied, players read them as lost.
        collectAll: () => {
          const r = this.act({ kind: 'collectAll', cls });
          if (!r.ok) return this.hud.refuse(NOTHING_TO_COLLECT);
          this.landed(r.done.item!);
          this.stashTab = 'uniques';
          this.hud.charLine(collectedLine(r.done.count!));
          refresh();
        },
        // The Gems tab's Collect gems button (2027-01-02): every jewel in the inventory into the Gems tab, in inventory
        // order, until it is full; what doesn't fit stays in the inventory. Refused with the empty or full line.
        collectGems: () => {
          const r = this.act({ kind: 'collectGems', cls });
          if (!r.ok) return this.hud.refuse(r.error === 'tabRoom' ? GEMS_TAB_FULL : GEMS_NONE);
          this.landed(r.done.item!);
          this.hud.charLine(collectedGemsLine(r.done.count!));
          refresh();
        },
        // A twin that rolls better than the kept copy (HOR-3896), from its card's Swap: in, the kept one in its cell.
        swapTwin: (twin: Item) => this.swapIn(cls, twin, refresh),
        // A kept card's KEEP or SELL (HOR-5272, HOR-9330): the LOOT FILTER keeps every copy of it found, sells every one,
        // or its line decides again, as the card's click or right-click chose. Through the filter's own door, as Options'
        // setter: a run logs it for its replay, and online it's the lootFilter action.
        keepAll: (item: Item, choice: TwinChoice) => {
          // Logged as the card's key and choice (HOR-9443, lootFilter.ts lootCommand), never the whole filter with its lists.
          const [call, ...args] = lootCommand(this.save.lootFilter ?? {}, withTwinChoice(this.save.lootFilter ?? {}, item, choice));
          this.command(call, ...args);
          refresh();
        },
        // A phone's Stash or Inventory button (HOR-2256): the item in hand across, as Ctrl-click moves one. From the
        // stash into the inventory's first free cell; from anywhere else into the stash's open tab.
        moveHeld: () => {
          const held = save.cursor;
          if (!held) return;
          const toBag = heldFromStash(held.from);
          const page = toBag ? 'personal' : this.openStashTab(cls);
          if (!toBag && page === 'uniques' && !isJewel(held.item)) return keepHeld();
          const r = this.act({ kind: 'moveHeld', cls, page });
          if (!r.ok) {
            if (r.error === 'full') return this.inventoryFull(cls, () => this.hud.refuse('Your inventory is full'));
            if (r.error === 'bound') return this.refuseBound(cls);
            if (r.error === 'jewels') return this.hud.refuse(GEMS_TAB_NOTE);
            if (r.error === 'tabRoom') return this.hud.refuse('No room in this tab');
            return;
          }
          this.landed(held.item);
          refresh();
        },
      }),
      // The item in hand sold to Charsi: put down on her panel, on her store or her gamble, as D2's trade window takes
      // it; on a touch screen by the Sell button (HOR-393), which in a run stands beside Drop (HOR-1266), as a mouse's
      // Shift-click sells there.
      // Selling what the hero (or her merc) wore asks first (HOR-8023): the item in hand came off a paper doll. Not on the
      // Forge's page, where it goes on the anvil and nothing is sold.
      sellAsks: () => sellAsks(save.cursor, this.atForge()),
      sellHeld: () => {
        // On Charsi's Forge page (HOR-6256) the item goes on her anvil instead.
        if (this.atForge()) return this.toAnvil(refresh);
        const held = save.cursor;
        if (!held) return;
        const r = this.act({ kind: 'sellHeld' });
        // Not Wirt's Leg (HOR-376): it stays in the hand.
        if (!r.ok) return r.error === 'sale' ? this.refuseSale(held.cls) : undefined;
        this.sold(held.item, r.done.price!, r.done.soj, held.cls);
        refresh();
      },
      sell: (item) => {
        // Shift-click at Charsi's Forge (HOR-6256) puts it on her anvil, where it lies: nothing is sold there.
        if (this.atForge()) return this.onAnvil(item, refresh);
        const r = this.act({ kind: 'sell', cls, item: item.id });
        if (!r.ok) return r.error === 'sale' ? this.refuseSale(cls) : undefined;
        this.sold(item, r.done.price!, r.done.soj, cls);
        refresh();
      },
      pickUp: (item, from) => {
        if (!this.strayBack(cls) || save.cursor) return;
        // Off the paper doll it comes off, as in D2: what it gave goes with it. Out of the Charms window (HOR-1367) too.
        if ('slot' in from && ownerOf(from) !== owner) return;
        const r = this.act({ kind: 'pickUp', cls, item: item.id, from });
        if (!r.ok) return;
        // Off the Uniques tab, its twins on the floor are marked again (HOR-3143).
        if ('uniques' in from) this.refilter();
        refresh();
      },
      putDown: (name, cell, socket) => {
        const held = save.cursor;
        if (!held) return;
        // The Charms window (HOR-1367) takes charms alone, one Gheed's Fortune, and counts what lies in it. A quest item
        // is the hero's own (HOR-1636): her inventory or personal tab, never a shared tab or another's (the Codex is
        // anyone's, HOR-2581). Over two items, or off the grid, it stays in the hand, as in D2. A jewel goes into the
        // item under it, or in place of the one in the socket under the pointer (HOR-6137); Larzuk's Essence gives it
        // sockets or joins its stack (HOR-4663). Over one item, that one comes up into the hand in its place.
        const r = this.act({ kind: 'putDown', cls, grid: name, cell, ...(socket !== undefined && { socket }) });
        if (!r.ok) {
          if (r.error === 'bound') return this.refuseBound(cls);
          if (r.error === 'jewels') return this.hud.refuse(GEMS_TAB_NOTE);
          if (r.error === 'charm' || r.error === 'one') return this.refuseCharm(cls, r.error);
          if (r.error.startsWith('socket:')) return this.refuseSocket(cls, r.error.slice('socket:'.length) as SocketRefusal);
          return;
        }
        this.putSounds(r.done, name !== 'charms' && !r.done.into);
        refresh();
      },
      wear: (slot, socket) => {
        const held = save.cursor;
        if (!held) return;
        // A jewel or Larzuk's Essence on worn gear goes into it (HOR-4663), its stats on at once; nothing wears one.
        // Else what the slot held comes up into the hand, and what the item takes off besides (a shield for a
        // two-handed weapon) goes into the inventory.
        const r = this.act({ kind: 'wear', cls, owner, slot, ...(socket !== undefined && { socket }) });
        if (!r.ok) {
          if (r.error === 'wear') return this.refuseWear(cls, held.item, stash, owner);
          if (r.error === 'swapRoom') return this.inventoryFull(cls, () => this.hud.banner('No room to swap that', 'normal'));
          if (r.error.startsWith('socket:')) return this.refuseSocket(cls, r.error.slice('socket:'.length) as SocketRefusal);
          return;
        }
        this.putSounds(r.done, false);
        refresh();
      },
      release: () => {
        if (!this.putBack()) return false;
        refresh();
        return true;
      },
      // In a run, put down outside the panels it falls to the ground at the hero's feet (HOR-213), as in D2. Between
      // runs there's no ground: Charsi buys what isn't wanted, and a click outside leaves it in the hand. Wirt's Leg,
      // which she won't buy (HOR-376), is let go of there as D2's town lets it fall, and it's gone (HOR-1271). The camp
      // is between runs too: its floor shows no items and picks none up, so one laid there was lost unseen (HOR-1301).
      ...this.dropAction(stash, refresh, cls),
      close: () => {},
    };
  }

  /**
   * The sounds and line of an item put down or worn (an action's `done`): D2's sound of the item it landed on or in, the
   * sockets Larzuk's Essence gave, and with `floor` the floor's loot looked at again (a plain move, HOR-3143).
   */
  private putSounds(done: Done, floor: boolean) {
    if (done.item) itemSound(done.item.base);
    if (done.sockets !== undefined) this.hud.charLine(socketedText(done.sockets));
    if (floor) this.refilter();
  }

  /** What `owner`'s doll can't wear (Game.wearable's refusal): the hero's "I can't" and who it's for, a hireling's "I can't" alone. */
  private refuseWear(cls: ClassName, item: Item, between: boolean, owner: GearOwner) {
    if (owner === HERO) this.refuse(item, cls, between);
    else speak(cls, 'impossible');
  }

  /**
   * The character screen's drop (dropGuard.ts heldDrop): to the ground only in a run, never in the camp, whose floor
   * holds no items (HOR-1301). There a click outside with anything but Wirt's Leg or a Horadric Codex (HOR-2939) in
   * hand has the hero say D2's "I can't", and the item stays in the hand, as a quest item does anywhere (HOR-1636): it
   * never drops.
   */
  private dropAction(stash: boolean, refresh: () => void, cls: ClassName): Pick<CharacterActions, 'drop' | 'cantDrop'> {
    const held = this.save.cursor;
    // A quest item of Cain's never drops (HOR-1636): not to a run's ground, nor let go of between runs. The Codex does,
    // and a spent copy, whose gift is hers already (HOR-2982).
    if (held && heldBound(this.save, held.cls, held.item)) return { cantDrop: () => speak(cls, 'impossible') };
    const kind = heldDrop(!stash && !this.camp, !!held && (isWirtsLeg(held.item) || isCodex(held.item) || spentCopy(this.save, held.cls, held.item)));
    if (kind === 'ground') return { drop: () => this.dropHeld(cls, refresh) };
    if (kind === 'discard') return { drop: () => this.discardHeld(refresh) };
    return this.camp ? { cantDrop: () => speak(cls, 'impossible') } : {};
  }

  /**
   * The item in hand dropped on the ground at the hero's feet (HOR-213). It's off the save from here on: lying on the
   * ground it's lost with the run unless she picks it up again, as in D2. Off the paper doll its stats came off as it
   * was picked up.
   */
  private dropHeld(cls: ClassName, refresh: () => void) {
    const held = this.save.cursor;
    const world = this.world;
    // Never on the camp's floor (HOR-1301): it shows no items, so the item would be gone.
    if (!held || this.state !== 'character' || this.camp || world?.player.cls !== cls || held.cls !== cls) return;
    delete this.save.cursor;
    writeSave(this.save);
    layItem(world, held.item, world.player.x, world.player.y, true);
    refresh();
  }

  /** The item in hand let go of between runs, where there's no ground to lay it on: gone (Wirt's Leg, HOR-1271; a Codex, HOR-2939). */
  private discardHeld(refresh: () => void) {
    if (this.act({ kind: 'discardHeld' }).ok) refresh();
  }

  /** D2's vendors take no quest item: Wirt's Leg isn't sold (HOR-376), nor Cain's rewards (HOR-1636). */
  private refuseSale(cls: ClassName) {
    speak(cls, 'impossible');
    this.hud.refuse(`${this.vendor()} won't buy that`);
  }

  /** The stash's Uniques tab keeps D2's uniques and set items alone (HOR-846, HOR-174). */
  private refuseUnique(cls: ClassName) {
    speak(cls, 'impossible');
    this.hud.refuse('Only unique and set items go there');
  }

  /** The Uniques tab keeps one of each (HOR-846): a twin of one kept there is refused, wherever it's put (HOR-3135). */
  private refuseTwin(cls: ClassName) {
    speak(cls, 'impossible');
    this.hud.refuse('You have kept one already');
  }

  /**
   * `twin`, in `cls`'s inventory or a stash tab she reaches, swapped for the Uniques tab's copy when it rolls better
   * (HOR-3896, saveActions.ts swapTwin): it goes in, and the kept one goes into the cell it left, said so.
   */
  private swapIn(cls: ClassName, twin: Item, refresh: () => void) {
    const r = this.act({ kind: 'swapTwin', cls, item: twin.id });
    if (!r.ok) {
      if (r.error === 'twin') return this.refuseTwin(cls);
      // A runeword's copies can stand on bases of other sizes: with no room for the kept one, nothing moves.
      if (r.error === 'tabRoom') return this.hud.refuse('No room in this tab');
      return;
    }
    this.landed(twin);
    this.hud.charLine(SWAPPED_IN_PLACE);
    refresh();
  }


  /**
   * Right-click (a finger's hold) on a charm (HOR-1367): from the inventory or the open stash tab into the Charms
   * window's first free cell, or out of it into the inventory's, as gear goes on and off (saveActions.ts moveCharm).
   */
  private moveCharm(cls: ClassName, item: Item, stash: boolean, refresh: () => void) {
    const goingIn = !charmsOf(this.save, cls).includes(item);
    const r = this.act({ kind: 'moveCharm', cls, item: item.id, stash });
    if (!r.ok) {
      if (r.error === 'full') return this.inventoryFull(cls, () => this.hud.refuse('Your inventory is full'));
      if (r.error === 'charm' || r.error === 'one') return this.refuseCharm(cls, r.error);
      if (r.error === 'charmRoom') return this.refuseCharm(cls, 'room');
      return;
    }
    // Shut, the window hid the charm as it went in (HOR-3713): it opens, or where it can't (beside the stash, in a trade
    // window, over another hero's screen: HOR-5451), a line says where.
    if (goingIn && !this.hud.revealCharms(cls)) this.hud.charLine(`Moved to the Charms window${keyNote('charms')}`);
    itemSound(item.base);
    refresh();
  }

  /** What the Charms window refuses (HOR-1367), with the hero's "I can't": a non-charm, a second Gheed's Fortune, a full window. */
  private refuseCharm(cls: ClassName, why: 'charm' | 'one' | 'room') {
    speak(cls, 'impossible');
    this.hud.refuse(why === 'charm' ? 'Only charms go there' : why === 'one' ? 'You can only carry one of these' : 'No room in the Charms window');
  }

  /** A quest item put where it can't go (HOR-1636): a shared tab of the stash, or another hero's grid. */
  private refuseBound(cls: ClassName) {
    speak(cls, 'impossible');
    this.hud.refuse('Only this hero can keep that');
  }

  /**
   * Akara's reset taken (HOR-3213): Cain's Tomes and Books back to choose again, into her bag as far as it has room,
   * then her re-draft where she stands. They're new items, so online the hand-over waits for the server's seed: its
   * handler runs again once it's in, and only then the re-draft opens, as a Token's does (useToken). Opened while the
   * hand-over waited, the re-draft's own roll was answered 'pending' with no handler to run again (sync.ts act): Akara's
   * menu gone, no hand shown, the camp held still till a reload (HOR-7956).
   */
  private handBackThenRedraft(cls: ClassName) {
    if (this.cainHandOver(cls, () => this.handBackThenRedraft(cls)).pending) return;
    this.redraftKept(undefined, true);
  }

  /** Akara's stats-only reset's end (HOR-8314): Cain hands back the Tomes it returned (online once its seed is in), then `then`. */
  private handBackThenStand(cls: ClassName, then: () => void) {
    if (this.cainHandOver(cls, () => this.handBackThenStand(cls, then)).pending) return;
    then();
  }

  /**
   * Cain hands `cls` the rewards he holds for her (cainRewards.ts handOver; part 3's talk calls it, HOR-1635): each that
   * fits goes into her inventory. With any that doesn't, she says D2R's "I can't carry anymore." and its quest stays at
   * "Return to Deckard Cain for your reward."
   */
  cainHandOver(cls: ClassName = this.kit.id, again?: () => void): Handover & { pending?: true } {
    const r = this.act({ kind: 'cainHandOver', cls }, again);
    // Online, a reward to hand over is a new item, which waits for the server's seed: `again` runs once it's in.
    if (!r.ok && r.error === 'pending') return { given: [], waiting: [], pending: true };
    const handover: Handover = { given: (r.ok && r.done.given) || [], waiting: (r.ok && r.done.waiting) || [] };
    if (handover.given.length) play('drop.book');
    if (handover.waiting.length) {
      speak(cls, 'inventoryFull');
      this.hud.banner("I can't carry anymore.", 'normal');
    }
    return handover;
  }

  /**
   * `cls` uses quest item `item` (HOR-1636): right-click, or a finger's hold, on the character screen. A Book of Skill
   * opens D2's skill tree to take its tree; a Tome lights the attributes' "+"; anything refused says why under the
   * screen (HOR-2578): a copy, the Malus (Charsi's), the Search for Cain's items (their step), a Book or Tome away from
   * the hero's own screen in a run or the camp.
   */
  private useQuest(cls: ClassName, item: Item, refresh: () => void) {
    // The Standard of Heroes (HOR-6135): D2's trophy, no use and no quest, so nothing to refuse either.
    if (questItemKind(item) === 'standard') return;
    if (questItemKind(item) === 'codex') return this.readCodex(cls, item, refresh);
    if (questItemKind(item) === 'token') return this.useToken(cls, item, refresh);
    const use = this.regift(cls, () => this.questUse(cls, item));
    if (!use) return refresh();
    if (use.kind === 'used') this.questUsed(cls, item, use);
    else if ((use.kind === 'tree' || use.kind === 'attribute') && !this.readsHere(cls, use.kind)) this.refuseQuest(cls, TOUCH ? REFUSALS.placeTouch : REFUSALS.place);
    else if (use.kind === 'tree') return this.readBook(cls, item, use.taken);
    else if (use.kind === 'attribute') return this.openTome(cls, item);
    else this.refuseQuest(cls, use.kind === 'search' ? (questItemKind(item) === 'key' ? SEARCH_LINES.stones : SEARCH_LINES.akara) : refusalLine(use));
    refresh();
  }

  /**
   * A Token of Absolution used (HOR-3213): a free full re-draft, as Akara's, taking no gold and none of her free ones,
   * from the hero's own character screen. In the camp it's Akara's (meta.ts absolve, redraftKept): her bank and her
   * saved run reset and re-drafted where she stands. In a run of hers, there and then (redraftLive): her bank reset to
   * re-draft before a run next starts from it (meta.ts absolveInRun), the act's start the saved run keeps reset too
   * (runSave.ts redrafted), and the run's own build reset where she stands (resume.ts resetRun) and re-drafted on the
   * level-up's screens, the run paused as a level-up's cards pause it. Each within what a legit hero of hers holds
   * (meta.ts legitMost). Cain's Tomes and Books go back to be chosen again, handed over as far as there's room. Refused,
   * kept, with its reason under the screen: anywhere else (Charsi's or the stash's window, a run that's over), in a
   * retired copy's run, and before her first Baal (no bank to re-draft).
   */
  private useToken(cls: ClassName, item: Item, refresh: () => void) {
    const own = this.state === 'character' && this.kit.id === cls && this.world?.player.cls === cls;
    const camp = own && !!this.camp && this.characterReturn === 'camp';
    const run = own && !this.camp && this.inRun && this.characterReturn === 'playing' && !this.trade && !this.runOver && !this.won;
    const refuse = (line: string | null) => {
      this.refuseQuest(cls, line);
      refresh();
    };
    if (!camp && !run) return refuse(TOUCH ? REFUSALS.tokenTouch : REFUSALS.token);
    if (run && this.whose !== 'hero') return refuse(REFUSALS.tokenOwn);
    if (!keptHero(this.save, cls)) return refuse(REFUSALS.tokenBank);
    if (camp) {
      // A save action (HOR-7599, saveActions.ts useToken): refused (`rule`) with no bank, as absolve's null was.
      // Cain's Tomes and Books handed back are new items: online it waits for the server's seed, then runs again.
      const r = this.regift(cls, () => this.act({ kind: 'useToken', cls, item: item.id }, () => this.useToken(cls, item, refresh)));
      if (!r.ok && r.error === 'pending') return;
      const use = r.ok ? r.done.use : null;
      if (use?.kind !== 'used') return refuse(use ? refusalLine(use) : REFUSALS.tokenBank);
      this.hud.closeCharacter();
      this.questUsed(cls, item, use);
      return this.redraftKept(undefined, true);
    }
    const absolved = this.regift(cls, () => absolveInRun(this.save, cls, item, this.runHost(), this.runSaver));
    if (absolved?.use.kind !== 'used') return refuse(absolved ? refusalLine(absolved.use) : REFUSALS.tokenBank);
    // Her owed picks are the re-draft's now; the act's start reset too, written as it stands.
    this.redraftOwed = 0;
    this.checkpointRun();
    this.hud.closeCharacter();
    this.questUsed(cls, item, absolved.use);
    this.redraftLive(absolved.owed);
  }

  /**
   * The run's hero re-drafts there and then (HOR-3213, a Token of Absolution's, useToken): her `owed` picks on the
   * level-up's screens over the paused run, the re-draft's own cards as Akara's (redraftKept: redraftChoices, each card
   * to its max, her evolutions as cards of their own, Done on a last hand of them), in the run's own slots and drawn for
   * its difficulty, each card on the run's hero at once (applyRedraft). Its Reroll, Skip and Banish are a new run's
   * (newBuild's and Charsi's ranks), and what she spends of them and the cards she banishes hold for it alone (an
   * evolution's ban until her next re-draft, HOR-4139, HOR-4849): her run's own counts come back after. Done, the run goes on at her level with the new build, what found no slot kept as the
   * run's `redraft` (redraftOwed, as a level-up at her next difficulty), the skill modifier points on what she no longer
   * holds freed, and her stat points to place (or AUTO STATS's, as ever).
   */
  private redraftLive(owed: number) {
    const build = this.build;
    const world = this.world;
    const cls = this.kit.id;
    const difficulty = world.difficulty;
    const kept = { rerolls: build.rerolls, skips: build.skips, banishes: build.banishes };
    const fresh = newBuild(this.kit, 'normal');
    applyRunPowerUps(this.save, fresh);
    Object.assign(build, { rerolls: fresh.rerolls, skips: fresh.skips, banishes: fresh.banishes });
    const done = () => {
      Object.assign(build, kept);
      // Its bans end with it, but an evolution's, which holds until her next re-draft (HOR-4139, HOR-4849): no chest
      // evolves it meanwhile.
      build.banished = new Set(evolutionBans(build.banished));
      this.redraftOwed = Math.max(0, owed);
      legitAgain(this.save);
      const freed = freeUnheldMods(this.save, cls, [...build.skills.map((s) => s.id), ...Object.keys(build.passives)]);
      if (freed > 0) world.player.skillMods = skillModsOf(this.save, cls);
      writeSave(this.save);
      this.keepClassArt();
      this.state = 'playing';
      this.hud.banner(...((owed > 0 ? [`${owed} levels wait for a free slot`, 'normal'] : ['Your hero is drafted anew', 'unique']) as [string, 'normal' | 'unique']));
      if (freed > 0) this.hud.banner(`${freed} Skill Modifier Points on skills no longer drafted are free again`, 'normal');
      const points = build.unspent ?? 0;
      if (points > 0 && !autoStats()) this.hud.banner(TOUCH ? `${points} stat points to place on the character screen` : `${points} stat points to place on the character screen${keyNote('character')}`, 'normal');
    };
    const passed = new Set<string>();
    const draw = () => redraftChoices(build, owed, difficulty, passed);
    const offer = () => {
      let choices = draw();
      if (choices.length === 0) return done();
      this.state = 'levelUp';
      const show = () => {
        // A hand gone empty (her banishes took the last of it) ends it, as redraftKept's does.
        if (choices.length === 0) {
          this.hud.closeLevelUp();
          return done();
        }
        this.classArt.want(choices.flatMap(({ choice: c }) => (c.type === 'skill' || c.type === 'respec' || c.type === 'evolve' ? [c.id] : [])));
        const last = choices.every(({ choice }) => choice.type === 'evolve');
        const views = choices.map(({ choice, levels }) => describeRedraft(choice, levels, build, world.player));
        this.showLevelUp(
          views,
          build,
          {
            pick: (i) => {
              if (choices[i].choice.type !== 'evolve') for (const { choice } of choices) if (choice.type === 'evolve') passed.add(choiceKey(choice));
              owed -= applyRedraft(build, world, choices[i].choice, choices[i].levels).placed;
              offer();
            },
            reroll: () => {
              build.rerolls--;
              choices = draw();
              show();
            },
            skip: () => {
              build.skips--;
              choices = draw();
              show();
            },
            banish: (i) => {
              build.banishes--;
              build.banished.add(choiceKey(choices[i].choice));
              choices = draw();
              show();
            },
            ...(last && { done }),
            redraft: true,
          },
          offerStatus(build, choices.map(({ choice }) => choice)),
        );
      };
      show();
    };
    this.hud.banner(`Re-draft: ${owed} levels to place`, 'normal');
    offer();
  }

  /** The hero's "I can't", and why under the character screen (HOR-2578). */
  private refuseQuest(cls: ClassName, line: string | null) {
    speak(cls, 'impossible');
    if (line) this.hud.refuse(line);
  }

  /**
   * Whether `cls` can read a Book (`tree`) or a Tome (`attribute`) here (HOR-2578): on her own screen or her
   * mercenary's, in a run or the camp, as the hero standing there; a Book only where D2's skill tree is. Not from
   * Charsi's, Gheed's or the stash chest's windows (state 'town'), nor the screen Charsi's opens (`town`): those hide
   * the stats panel a Tome's "+" are on, and lead to no skill tree.
   */
  private readsHere(cls: ClassName, kind: 'tree' | 'attribute') {
    if (kind === 'tree' && !this.hud.hasSkillTree && !this.replayMode) return false;
    return this.state === 'character' && this.characterReturn !== 'town' && this.kit.id === cls && this.world?.player.cls === cls;
  }

  /**
   * A Horadric Codex read (HOR-2581): one more skill modifier point for `cls`, spent in the skill tree, and the Codex is
   * gone from wherever it lay. At the class's last point she says "I can't" and keeps it, for another hero.
   */
  private readCodex(cls: ClassName, item: Item, refresh: () => void) {
    const full = () => {
      speak(cls, 'impossible');
      this.hud.refuse(`You have all ${MAX_MOD_POINTS} Skill Modifier Points. Keep it for another hero`);
      return refresh();
    };
    if (this.runOwns) {
      if (!addModPoint(this.save, cls)) return full();
      if (stackCount(item) > 1) setCount(item, stackCount(item) - 1);
      else lift(this.save.inventoryByClass[cls] ?? [], item) || Object.values(this.save.stashTabs).some((tab) => tab && lift(tab, item));
    } else {
      // In the camp a save action (HOR-7599, saveActions.ts readCodex): refused at the most points (`rule`).
      const r = this.act({ kind: 'readCodex', cls, item: item.id });
      if (!r.ok) return r.error === 'rule' ? full() : refresh();
    }
    writeSave(this.save);
    play('quest.done');
    // On the screen it was read on: the HUD's banners are under it, and never seen there.
    this.hud.charLine(TOUCH ? '+1 Skill Modifier Point. Tap a skill button, then a skill' : `+1 Skill Modifier Point. Click a skill in the skill tree${keyNote('skills')}`);
    refresh();
  }

  /**
   * A Book of Skill read: the character screen gives way to D2's skill tree, whose tab clicked twice (or one of its
   * skills, HOR-2878) takes the tree, and comes back. A tree another Book has says so (HOR-2578).
   */
  private readBook(cls: ClassName, item: Item, taken: number[]) {
    const returnTo = this.characterReturn;
    this.hud.closeCharacter();
    // The tree taken goes through the command door (HOR-7086), the pick kept for it (gameCall 'tree').
    this.treePick = (page: number) => {
      this.treePick = null;
      const use = this.regift(cls, () => this.questUse(cls, item, page));
      this.openCharacter(returnTo, cls);
      if (use?.kind === 'used') this.questUsed(cls, item, use);
      else if (use) this.refuseQuest(cls, refusalLine(use));
    };
    this.hud.chooseTree(
      this.kit,
      taken,
      (page) => void this.command('tree', page),
      // On the tree, in the line that asked: it's up in the screen's place, and covers the HUD's notices.
      () => {
        speak(cls, 'impossible');
        this.hud.treeLine(REFUSALS.taken, true);
      },
    );
    // What to do, on the tree itself (HOR-2578): HOR-2246's banner was under the tree's frame, and never seen.
    this.hud.treeLine(TOUCH ? 'To take a tree, tap one of its skills or its tab twice' : 'To take a tree, click one of its skills or its tab twice');
  }

  /**
   * A Lam Esen's Tome opened: the attributes' "+" light on the hero's own screen, its stats in view (HOR-2578): from
   * her mercenary's panel, hers in its place, and in portrait its Character tab, not the Inventory tab it was held on.
   */
  private openTome(cls: ClassName, item: Item) {
    const returnTo = this.characterReturn;
    const refresh = () => this.openCharacter(returnTo, cls);
    this.tomeRead = { cls, item, refresh };
    refresh();
    this.hud.showStats();
    this.hud.banner(TOUCH ? 'Tap the + of the attribute to raise' : 'Click the + of the attribute to raise', 'normal');
  }

  /** The Tome being read takes `attribute`: its five points go there, and the screen is drawn again. */
  private readTome(attribute: Attribute) {
    const read = this.tomeRead;
    if (!read) return;
    this.tomeRead = null;
    const use = this.regift(read.cls, () => this.questUse(read.cls, read.item, attribute));
    if (use?.kind === 'used') this.questUsed(read.cls, read.item, use);
    read.refresh();
  }

  /**
   * `item` used (cainRewards.ts useQuestItem), with its tree or attribute where it takes one: in the camp a save action
   * (HOR-7599, saveActions.ts useQuest), written and sent as any; in a run on the save itself, the run's, as before.
   * Null where the action was refused (the item gone from where it lay), nothing used.
   */
  private questUse(cls: ClassName, item: Item, choice?: number | Attribute): QuestUse | null {
    if (this.runOwns) return useQuestItem(this.save, cls, item, choice);
    const r = this.act({ kind: 'useQuest', cls, item: item.id, ...(choice !== undefined && { choice }) });
    return r.ok ? (r.done.use ?? null) : null;
  }

  /** A quest item used: saved, with its D2 sound and its name; a Token's Books and Tomes handed back as Cain hands them. */
  private questUsed(cls: ClassName, item: Item, use: Extract<QuestUse, { kind: 'used' }>) {
    writeSave(this.save);
    const kind = questItemKind(item);
    play(kind === 'potion' ? 'pickup.potion' : kind === 'scroll' || kind === 'horadric' ? 'drop.scroll' : 'drop.book');
    this.hud.banner(item.name, 'unique');
    if (use.handover?.waiting.length) {
      speak(cls, 'inventoryFull');
      this.hud.banner("I can't carry anymore.", 'normal');
    }
  }

  /**
   * Runs `change` to Cain's record and gives `cls`'s hero standing now (the run's, or the camp's) what it changed of her
   * gifts (HOR-1636): the old come off and the new go on, as makePlayer gives every hero made after. Life she gains
   * comes full, as the Vitality passive's does.
   */
  private regift<T>(cls: ClassName, change: () => T): T {
    const before = cainGifts(this.save, cls);
    const result = change();
    const player = this.world?.player;
    if (player && player.cls === cls) {
      const life = player.life;
      const max = player.maxLife;
      applyGifts(player, before, -1);
      applyGifts(player, cainGifts(this.save, cls), 1);
      player.life = Math.min(player.maxLife, life + Math.max(0, player.maxLife - max));
      if (this.build) syncPassives(player, this.build.passives);
    }
    return result;
  }

  /**
   * An item sold to Charsi for `price` (saveActions.ts sell, sellHeld): D2's sound of the gold, and a notice. She keeps it
   * to sell back between runs until the hero's next run (HOR-261).
   */
  private sold(item: Item, price: number, soj: string[] | undefined, cls: ClassName) {
    itemSound('Gold');
    this.hud.note(`Sold ${trItem(item.name, item.rarity, item.base)} for ${wholeNumber(price)} gold`);
    // A Stone of Jordan's lines (clone.ts sojSold), from the sale's own step (HOR-7599: the ledger is the sale's); or,
    // with no Terror tier open, the line that it counted for nothing (HOR-9525).
    this.sojSale(cls, item, soj);
  }

  /**
   * The item in the hand back where it came from (HOR-181), as the screen closes, a run starts or Esc is pressed; false
   * with nothing in hand. Back on a paper doll it changes its owner's gear again (HOR-1690); a doll no one wears now
   * (a merc gone) sends it to the grids (saveActions.ts putBack, meta.ts putBackTo).
   */
  /**
   * Another hero's item in the hand put back where it came from (HOR-8124), before `cls`'s gear is drawn or touched: her
   * screen never shows it, and while the save held it every pick-up there was refused (pickUp's `save.cursor`), so a
   * finger's tap on her stash lit the item's sockets and nothing more, no box and nothing in hand. Online the putBack a
   * closing window sends can wait behind a roll's seed (sync.ts act, `pending`), and the window shut with the item still
   * held; an offline save puts such an item back as it's read (meta.ts loadSave), the server's save never did. Whether
   * the hand is free of it now (one naming no hero, a husk, is left as it was: putBack has no hero to put it on).
   */
  private strayBack(cls: ClassName): boolean {
    const held = this.save.cursor;
    return !held?.cls || held.cls === cls || this.putBack();
  }

  private putBack() {
    const held = this.save.cursor;
    if (!held) return false;
    const r = this.act({ kind: 'putBack' });
    if (!r.ok) return false;
    itemSound(held.item.base);
    // Put anywhere but where it was taken from, it's said where (HOR-5694): unsaid, it was read as deleted.
    const { item } = held;
    if (r.done.aside !== undefined) this.hud.banner(putBackLine(trItem(item.name, item.rarity, item.base), r.done.aside), 'normal');
    // Back on its place on the Uniques tab, its twins on the floor lose their marker (HOR-3143).
    this.refilter();
    return true;
  }

  /**
   * An item moved between a hero's inventory and the stash: saved, with the sound D2 makes as it's set down. The
   * floor's gear is looked at again, in case the Uniques tab changed (HOR-3143): at the act's smith, mid-run.
   */

  /** Larzuk's Essence refused (HOR-4663), as D2's Larzuk refuses: the hero's "I can't", and why. */
  private refuseSocket(cls: ClassName, why: SocketRefusal) {
    speak(cls, 'impossible');
    this.hud.refuse(SOCKET_REFUSALS[why]);
  }

  /**
   * Larzuk's Essence clicked on its count beside the keys (HOR-8315; before it, a right-click on its stack in a grid,
   * HOR-4663): one off its stack into the hand to use (Held.use), the rest left in the count, as D2's tome turns the
   * cursor into its scroll; Esc or putting it down anywhere but an item lets go of it, into the count again
   * (saveActions.ts liftToUse, putDown).
   */
  private liftToUse(cls: ClassName, stack: Item, stash: boolean, refresh: () => void) {
    if (!this.act({ kind: 'liftToUse', cls, item: stack.id, stash }).ok) return;
    itemSound(stack.base);
    refresh();
  }

  /**
   * An item moved between a hero's inventory and the stash (an action, written already): the sound D2 makes as it's
   * set down, and the floor's gear looked at again in case the Uniques tab changed (HOR-3143): at the act's smith, mid-run.
   */
  private landed(item: Item) {
    itemSound(item.base);
    this.refilter();
  }

  /** No room in `cls`'s inventory: the notice, and the hero's "I can't carry any more" (HOR-177). */
  private inventoryFull(cls: ClassName, notice: () => void) {
    notice();
    speak(cls, 'inventoryFull');
  }

  /** D2's refusal of gear the class can't use: the hero's "I can't", and who it's for in red, and how it gets to them. */
  private refuse(item: Item, cls: ClassName, stash: boolean) {
    speak(cls, 'impossible');
    const owners = itemClasses(item).filter((c) => c !== cls);
    const name = (c: ClassName) => ROSTER.find((entry) => entry.id === c)?.name ?? c;
    // Another hero's: the way to them is the stash (HOR-145), here or at Charsi's after the run.
    const way = stash ? 'Stash it' : "Stash it at Charsi's";
    this.hud.refuse(owners.length === 1 ? `Only the ${name(owners[0])} can use that. ${way}` : 'No one can use that');
  }

  /**
   * Changes `cls`'s gear and saves it. The run's hero, when it's that class, swaps the gear's stats (refreshGear)
   * and is re-dressed; another class's gear (Charsi's at the campfire) only changes the save.
   */
  private changeGear(cls: ClassName, mutate: () => void) {
    mutate();
    // Her gear changed: an edited save checked again, legit once nothing worn fails (HOR-2926).
    legitAgain(this.save);
    writeSave(this.save);
    this.afterGear(cls, HERO);
  }

  /**
   * A save change as an action (HOR-7088, saveActions.ts): committed to this save with a seed of its own (tried on a
   * copy first, so a refusal changes nothing), written once it passed, and each doll it changed taken on (afterGear).
   */
  private act(action: ActionBody, again?: () => void): ActionResult {
    // Online (HOR-7088): the sync commits it to the game's copy and sends it, a roll waiting for the server's seed
    // ('pending', then `again`, the screen's handler, runs once it's in). Nothing is written to the device.
    const online = onlineHere();
    if (online) {
      // Taken mid-run outside the game's doors (HOR-9108, `through`): counted with where it came from, and taken as ever.
      if (this.doors === 0 && this.onlineRun && this.inputLog && this.inRun) noteUnpressed(action.kind, new Error().stack);
      const result = online.sync.act(action, this.actionEnv(), again && (() => this.through(again)));
      if (result.ok) for (const change of result.done.gear ?? []) this.afterGear(change.cls, change.owner);
      return result;
    }
    if (this.replaySeeds) return this.replaySeedMarks ? this.replayMarked(action, again) : this.replayAct(action);
    const result = commit(this.save, { ...action, seed: newActionSeed() }, this.actionEnv());
    if (!result.ok) {
      // An id naming two items, or a save that can't be copied for a guarded step: refused, and worth knowing about.
      if (result.error === 'ambiguous' || result.error === 'uncopyable') diagnostics.note('error', `save action ${action.kind}: refused, ${result.error}`);
      return result;
    }
    if (!result.done.same) writeSave(this.save);
    for (const change of result.done.gear ?? []) this.afterGear(change.cls, change.owner);
    return result;
  }

  /** playTimings for what she wears now, worked out again only when that changes; null outside a lockstep run. */
  private timedFor: { key: string; timed: PlayTimings | null } | null = null;
  private playTimed(cls: ClassName): PlayTimings | null {
    if (!this.bank.lockstep) return null;
    const worn = this.equippedOf(cls);
    const key = `${cls}|${Object.entries(worn).map(([slot, item]) => `${slot}:${item?.base}:${item?.forge?.up ?? ''}`).join(',')}`;
    if (this.timedFor?.key !== key || !this.timedFor.timed) this.timedFor = { key, timed: playTimings(this.kit, worn) };
    return this.timedFor.timed;
  }

  /**
   * A replay's save actions (tools/replay/play.ts, HOR-7090): what the run took mid-run (a smith's window), each with the
   * seed and stamp the server applied it with, in order. Null but in a replay.
   */
  replaySeeds: { key: string; seed: number; stamp: number }[] | null = null;

  /**
   * The roll a replay took that, on the player's page, waited for the server's seed (replayAct): the world's time it was
   * pressed at, and where in `replaySeeds` the action the server applied next stands (`next`). Null with none waiting.
   */
  private replayWaiting: { at: number | null; next: number } | null = null;

  /**
   * `action` in a replay, as the online copy committed it (sync.ts act): a roll with the server's seed and stamp, the
   * next it applied for the same action; anything else with seed 0. A roll the server never applied is refused.
   *
   * And while a roll waits for its seed the page's copy takes nothing else (sync.ts act, 'pending'), though each press is
   * logged: refused here the same (HOR-7913). The server applied the run's actions in the order the copy took them
   * (account.ts act), so the wait ends at the next action it applied after the roll; where it applied none after it, once
   * a tick steps (a smith's window and the character screen hold the run). Not at a tick where it applied more (HOR-8459):
   * a seed can come after the run has stepped on, the window left and opened again, and a press meanwhile was refused on
   * her page. A player's gamble's seed came after she opened Charsi's window again: the same buy pressed (her page's offer
   * still the one waiting), then two sales, then the next offer bought. Ended at the tick, the replay's press bought the
   * next offer at once, the sales behind it were refused 'pending', and the weapon she gambled was "gone" when she picked
   * it up to wear: her honest run parted at act 4 batch 138. The next after the roll, not the list's first (HOR-8346): an action
   * the server applied before it that no replay presses (Akara's re-draft opened in the camp just after the run's
   * ticket) stays first for good: a player's seven sales after a smith's window rolled its stock were refused, the hero's
   * bag stayed full and the honest run parted. Taken by its key from further on, a player's gamble pressed again while
   * the one before waited was bought before the sales she made next, landed in another cell of her bag, and her honest
   * run parted at a sale naming an item the replay never made. A move with no roll waiting is done as before, sent or not
   * (a Hardcore tail's line went down before it reached the server).
   */
  private replayAct(action: ActionBody): ActionResult {
    const read = readAction(action);
    if (!read) return { ok: false, save: this.save, error: 'rule' };
    const key = stableJson(read);
    const seeds = this.replaySeeds!;
    const now = this.world?.time ?? null;
    const next = this.replayWaiting ? seeds[this.replayWaiting.next] : undefined;
    if (this.replayWaiting && (next?.key === key || (!next && this.replayWaiting.at !== now))) this.replayWaiting = null;
    const env = this.actionEnv();
    const probe = apply(this.save, { ...read, seed: 0 }, env);
    // Refused by its rule, it's refused so (HOR-8108): it changes nothing and sends nothing, whether a roll waited on her
    // page or not, and its screen's handler goes on from the refusal as hers did once her roll was in: a Ctrl-click of a
    // better twin to the Uniques tab ('better') swaps it in, the swap the server's next action. Answered 'pending' while
    // the replay's roll waited, the swap never ran, its seed stayed first, and every press behind it was refused too:
    // a player's honest Terror 426 clear (16 Nov) kept her bag full and parted at act 2 batch 21.
    if (!probe.ok) return probe;
    if (this.replayWaiting) return { ok: false, save: this.save, error: 'pending' };
    const at = seeds.findIndex((a) => a.key === key);
    if (probe.drew && at < 0) return { ok: false, save: this.save, error: 'pending' };
    const taken = at >= 0 ? seeds.splice(at, 1)[0] : null;
    const result = commit(this.save, probe.drew ? { ...read, seed: taken!.seed, stamp: taken!.stamp } : { ...read, seed: 0 }, env);
    if (!result.ok) return result;
    // Its seed taken out of the list, the server's next action stands where it stood.
    if (probe.drew) this.replayWaiting = { at: now, next: at };
    for (const change of result.done.gear ?? []) this.afterGear(change.cls, change.owner);
    return result;
  }

  /**
   * Whether the run's log marks where each roll's wait ended on the page (the `seed` command, HOR-8421; tools/replay/
   * play.ts sets it where any of its acts holds one): then a replay waits for the mark (replayMarked), and a log without
   * one, from a build before it, keeps replayAct's rule.
   */
  replaySeedMarks = false;

  /**
   * The roll a marked replay's copy waits on (replayMarked): its key and kind, the seed and stamp the server applied it
   * with (null where it never did: the page's wait ended in a refusal), and the screen's handler to run again; with the
   * handlers of what was asked behind it (sync.ts wait). Null with none waiting.
   */
  private markWaiting: { key: string; body: ActionBody; seed: { seed: number; stamp: number } | null; again?: () => void; behind: { key: string; again: () => void }[] } | null = null;
  /** The roll whose mark came, for its handler's act to commit with its seed (sync.ts `ready`). */
  private markReady: { key: string; seed: number; stamp: number } | null = null;

  /**
   * `action` in a replay whose log marks each roll's wait (HOR-8421), as the online copy takes it (sync.ts act), step for
   * step: a roll waits, and while it waits nothing else is taken ('pending'), a press with a handler kept behind it (but
   * a press again of what waits or is behind, and a re-draft's step, ON_A_HAND), till the log's `seed` mark, where the
   * page heard the server (replaySeedIn). replayAct's rule guessed where the seed came (the next press of what the server
   * applied next), and a seed that came across ticks broke it: a player's honest run left
   * Charsi's window with her stock's seed out; it came some 20 s and three windows later, and every press meanwhile was
   * refused on her page. The replay took her first Collect, the server's next action, at once (the one the server holds
   * was pressed again at her fourth window): its bag emptied 500 ticks early took Blinkbat's Form off the floor, the
   * floor's order parted, and her logged click on floor item 44 walked the two heroes to different items.
   */
  private replayMarked(action: ActionBody, again?: () => void): ActionResult {
    const read = readAction(action);
    if (!read) return { ok: false, save: this.save, error: 'rule' };
    const key = stableJson(read);
    const seeds = this.replaySeeds!;
    const env = this.actionEnv();
    const done = (result: ActionResult) => {
      if (result.ok) for (const change of result.done.gear ?? []) this.afterGear(change.cls, change.owner);
      return result;
    };
    const ready = this.markReady;
    if (ready && ready.key === key) {
      this.markReady = null;
      return done(commit(this.save, { ...read, seed: ready.seed, stamp: ready.stamp }, env));
    }
    const waiting = this.markWaiting;
    if (waiting) {
      if (again && !ON_A_HAND.has(read.kind) && key !== waiting.key && !waiting.behind.some((b) => b.key === key)) waiting.behind.push({ key, again });
      return { ok: false, save: this.save, error: 'pending' };
    }
    const probe = apply(this.save, { ...read, seed: 0 }, env);
    if (!probe.ok) return probe;
    const at = seeds.findIndex((a) => a.key === key);
    const taken = at >= 0 ? seeds.splice(at, 1)[0] : null;
    if (!probe.drew) return done(commit(this.save, { ...read, seed: 0 }, env));
    // A roll taken before the run's first act began, no act's log yet on this page (Tools of the Trade's craftOpen from
    // Charsi's menu, HOR-8111): its wait ended in the camp, where nothing is logged, so no `seed` mark ever comes for it.
    // Committed with the server's seed at once, as replayAct does. Held for its mark, every craft run's replay waited
    // at the camp for good ("act 1 never began") once its log held any mark.
    if (!this.inputLog && !this.inputLogs.length && taken) return done(commit(this.save, { ...read, seed: taken.seed, stamp: taken.stamp }, env));
    this.markWaiting = { key, body: read, seed: taken && { seed: taken.seed, stamp: taken.stamp }, again, behind: [] };
    return { ok: false, save: this.save, error: 'pending' };
  }

  /**
   * The log's `seed` mark in a replay (HOR-8421): the roll waiting is settled as the page's sync settled it (sync.ts send):
   * its handler runs again and commits it with the server's seed (or, with no handler, it's committed here), then what
   * was asked behind it, in order. A roll the server never applied (the page's wait ended in a refusal) commits nothing.
   */
  private replaySeedIn() {
    const waiting = this.markWaiting;
    if (!waiting) return;
    this.markWaiting = null;
    const { seed } = waiting;
    if (seed) {
      this.markReady = { key: waiting.key, ...seed };
      try {
        waiting.again?.();
      } finally {
        if (this.markReady) {
          this.markReady = null;
          const result = commit(this.save, { ...waiting.body, ...seed }, this.actionEnv());
          if (result.ok) for (const change of result.done.gear ?? []) this.afterGear(change.cls, change.owner);
        }
      }
    }
    let thrown: unknown = null;
    for (const { again } of waiting.behind) {
      try {
        again();
      } catch (error) {
        thrown ??= error;
      }
    }
    if (thrown) throw thrown;
  }

  /** The dolls an action's step reads (saveActions.ts ActionEnv): the hero's from the save, her hireling's from his tables too. */
  private actionEnv(): ActionEnv {
    return { gear: (save) => (cls, owner) => (owner === HERO ? heroGear(save)(cls, owner) : this.mercDollOn(save, cls, owner)) };
  }

  /**
   * `cls`'s hireling's doll on `save` (his worn set there) at his Strength and Dexterity, while he's `owner`: the online
   * server's rule too (mercDollOn.ts hirelingDoll, HOR-7594), at his level in the run under way here, or the one he
   * fights at next. A step reads what his type wears and where, never his level, so the two saves come out the same.
   */
  private mercDollOn(save: Save, cls: ClassName, owner: GearOwner) {
    const merc = activeMerc(save, cls);
    if (!merc || !BUILT.includes(merc.type)) return null;
    const inRun = !this.camp && this.world ? runMerc(this.world) : null;
    const level = inRun?.type === merc.type ? inRun.player.level : this.campMercLevel(merc.type);
    return hirelingDoll(save, cls, owner, this.hirelings, level);
  }

  /**
   * `owner`'s gear changed on the save: the run's hero, when it's that class, swaps the gear's stats (refreshGear) and is
   * re-dressed, another class's gear (Charsi's at the campfire) only changes the save; mid-run her hireling's body takes
   * what he wears now (merc.ts wearMerc), an aura on it drawn on him (HOR-3549).
   */
  private afterGear(cls: ClassName, owner: GearOwner) {
    if (owner !== HERO) {
      const worn = this.mercOf(cls)?.record.worn as Equipped | undefined;
      if (worn && !this.camp && this.world) {
        wearMerc(this.world, worn);
        this.borrowGearArt();
      }
      return;
    }
    if (this.world?.player.cls === cls) {
      this.refreshGear();
      this.fitBelt();
      // In the training ground (HOR-3185) a change of gear starts the meter over: what it reads is the new gear's.
      if (this.world.training) this.resetMeter();
    }
    // The class's look for its next run too, as after a run's end.
    if (this.kit?.id === cls) void this.dressHero();
  }

  /** Drinks the bottom potion of a belt column (0-3), D2's 1-4, during play. */
  /**
   * Rests a held skill, or takes it up again (HOR-373): a rested one keeps its level and slot and doesn't cast (skills.ts
   * updateSkills). The saved run rests the same ones.
   */
  private toggleRest(id: SkillId) {
    if (!this.inRun) return;
    const skill = this.build.skills.find((s) => s.id === id);
    if (!skill) return;
    if (skill.rested) delete skill.rested;
    else skill.rested = true;
    if (this.checkpointRun()) writeSave(this.save);
  }

  /**
   * Rests a skill her gear casts (HOR-4539), or takes it up again: it casts nothing while rested (gearSkills.ts), in this
   * run and the class's next ones, kept in the save (gearRest.ts).
   */
  private toggleGearRest(id: SkillId) {
    const player = this.world?.player;
    if (!this.inRun || !player) return;
    toggleGearRest(this.save, player.cls, id);
    player.restedGear = gearRested(this.save, player.cls);
    writeSave(this.save);
  }

  /**
   * The pad's interact (HOR-511): she walks into the act's open portal (or the cow portal), or up to the act's smith
   * beside it (HOR-489) when she's the nearer and hasn't just been to her, as a click on either would (HOR-1077).
   */
  private padInteract() {
    if (this.state === 'camp') return this.padInteractCamp();
    if (this.state !== 'playing') return;
    // An endgame level's end (HOR-8155, HOR-8286): the nearest portal is taken, as a click on it; or the Pit's smith
    // beside them, as the act's smith by its portal.
    const exits = this.clearing?.exits;
    if (exits) {
      const { player } = this.world;
      const nearest = exits.nearest(player.x, player.y);
      const gate = exits.portals[nearest];
      const smith = this.clearing?.smith;
      const far = (at: Spot) => floorDistance(at.x - player.x, at.y - player.y);
      if (smith && gate && this.clearing?.walkUp?.padCalls(far(smith), far(gate))) {
        this.clearing.walkUp.call();
        this.walkTarget = { x: smith.x, y: smith.y };
        return;
      }
      // Tyrael after a Terror tier's Baal (HOR-8944), as the Pit's smith: where he's the nearer, until he has spoken.
      const tyrael = this.clearing?.tyrael;
      if (tyrael && !tyrael.spoke && gate && this.clearing?.tyraelWalkUp?.padCalls(far(tyrael), far(gate))) {
        this.clearing.tyraelWalkUp.call();
        this.walkTarget = { x: tyrael.x, y: tyrael.y };
        return;
      }
      // The Siege's stash chest (HOR-8700), as the Pit's smith: where it's the nearer.
      const chest = this.clearing?.chest;
      if (chest && gate && this.clearing?.chestWalkUp?.padCalls(far(chest), far(gate))) {
        this.clearing.chestWalkUp.call();
        this.walkTarget = { x: chest.x, y: chest.y };
        return;
      }
      return this.takeExit(nearest);
    }
    // Or the stones' portal to Tristram, or Cain's gibbet (HOR-1634).
    const gate = this.redPortals()[0] ?? null;
    const portal = gate ?? this.search?.gibbetSpot;
    const smith = this.clearing?.smith;
    const { player } = this.world;
    const far = (at: Spot | null | undefined) => (at ? floorDistance(at.x - player.x, at.y - player.y) : Infinity);
    // Tyrael after Baal (HOR-3194), as a smith is: the nearer of him and the portal until he has spoken.
    const tyrael = this.clearing?.tyrael;
    if (tyrael && !tyrael.spoke && this.clearing?.tyraelWalkUp?.padCalls(far(tyrael), far(portal))) {
      this.clearing.tyraelWalkUp.call();
      this.walkTarget = { x: tyrael.x, y: tyrael.y };
      return;
    }
    const to = smith && this.clearing?.walkUp?.padCalls(far(smith), far(portal)) ? smith : portal;
    if (to === smith) this.clearing?.walkUp?.call();
    // Sent to a red portal, she goes through as she reaches it (HOR-3782), as a click on it sends her.
    this.callPortal(to === gate ? gate : null);
    if (to) this.walkTarget = { x: to.x, y: to.y };
  }

  /** The red portals open now, the one a pad's interact goes to first: the act's, the cow portal, the stones' to Tristram. */
  private redPortals(): Portal[] {
    return [this.clearing?.portal, this.cowPortal?.portal, this.search?.portalSpot].filter((p): p is Portal => !!p);
  }

  /**
   * What a red portal wants, said once a session the first time she walks into one and out again uncalled (HOR-4616):
   * keys players after HOR-3782 walked in, saw nothing happen, and stopped where it didn't count.
   */
  private hintPortal() {
    const missed = this.redPortals().filter((p) => p.missed);
    if (!missed.length) return;
    for (const p of missed) p.missed = false;
    if (this.portalHinted) return;
    this.portalHinted = true;
    this.hud.banner(PORTAL_HINT[TOUCH ? 'touch' : inputMode() === 'pad' ? 'pad' : 'keys'], 'normal', { key: 'portal-hint' });
  }

  /**
   * Sends her through `gate` as she reaches its foot (HOR-3782), or through none: every other red portal is no longer
   * called, so a click elsewhere or a step by a key or the stick takes back a click on one.
   */
  private callPortal(gate: Portal | null) {
    for (const p of this.redPortals()) p.entry.called = p === gate;
    this.portalGoal = gate ? { x: gate.x, y: gate.y } : null;
  }

  /**
   * The pad's interact in the camp (HOR-1129): she goes to the nearest of its people with something to say or sell, the
   * stash chest and the waypoint (HOR-1130), and talks to her, opens it or takes it.
   */
  private padInteractCamp() {
    const camp = this.camp;
    if (!camp || this.swapping) return;
    const heroes = camp.heroes.map((h) => ({ id: `hero:${h.cls}`, x: h.x, y: h.y }));
    const to = nearestSpot(this.world.player, [...camp.view.spots(), ...heroes]);
    if (!to) return;
    // A hero round the bonfire (HOR-1132): play as her.
    if (to.id.startsWith('hero:')) return void this.swapHero(to.id.slice(5) as ClassName);
    this.walkTarget = { x: to.x, y: to.y };
    camp.talkTo = to.id === 'waypoint' ? null : to.id;
    if (to.id === 'waypoint') camp.waypoint.call();
    else camp.waypoint.cancel();
  }

  /** A click or tap at (x, y) in the world: on the act's smith (her body, over her feet), it calls on her (HOR-489). */
  /** A click at `x`, `y`; `onLoot` when it picked out gear on the floor, which is for the loot, not her (HOR-5758). */
  private clickSmith(x: number, y: number, onLoot = false) {
    // The training ground's Larzuk (HOR-3185), as an act's smith. A click anywhere else drops a call on either.
    const trainer = this.trainer;
    if (trainer) trainer.walkUp.click(onSmith(x - trainer.smith.x, y - trainer.smith.y), onLoot);
    const smith = this.clearing?.smith;
    if (smith) this.clearing?.walkUp?.click(onSmith(x - smith.x, y - smith.y), onLoot);
    // The Siege's stash chest (HOR-8700), as the smith: one on it calls on it, one elsewhere drops the call.
    const chest = this.clearing?.chest;
    if (chest) this.clearing?.chestWalkUp?.click(onChest(x - chest.x, y - chest.y), onLoot);
    // And on Tyrael after Baal (HOR-3194): walking up, he speaks.
    const tyrael = this.clearing?.tyrael;
    if (tyrael && !tyrael.spoke && onTyrael(x - tyrael.x, y - tyrael.y)) this.clearing?.tyraelWalkUp?.call();
  }

  /** The pad's pick of a held skill (HOR-511, HOR-373): the next one left or right, framed on the strip for a while. */
  private padPickSkill(step: 1 | -1) {
    const held = this.build.skills.map((s) => s.id);
    if (held.length === 0 || !this.inRun) return;
    const at = this.padPicked ? held.indexOf(this.padPicked.id) : -1;
    const next = at < 0 ? (step > 0 ? 0 : held.length - 1) : (at + step + held.length) % held.length;
    this.padPicked = { id: held[next], until: performance.now() + PAD_PICK_MS };
    this.hud.pickSkill(held[next]);
  }

  /** Rests the picked skill or takes it up again; with none picked (or its frame gone), picks the first instead. */
  private padRest() {
    const picked = this.padPicked;
    if (!picked || performance.now() > picked.until) return this.padPickSkill(1);
    this.command('rest', picked.id);
    picked.until = performance.now() + PAD_PICK_MS;
  }

  private drinkFrom(column: number) {
    const belt = this.world?.belt;
    if (this.state !== 'playing' || !belt || column < 0 || column >= BELT_COLUMNS) return;
    // A Terror tier's No Potions in the Belt (HOR-548): the belt's potions wait for another run.
    // The hero's "I can't" and, as the belt is drawn shut, why (HOR-1463).
    if (this.world.terror && beltShut(this.world.terror.affixes)) {
      this.hud.banner(BELT_SHUT_LINE, 'normal', { key: 'belt-shut' });
      return void speak(this.kit.id, 'impossible');
    }
    const kind = take(belt, column);
    if (kind) drink(this.world, kind);
  }

  /**
   * The belt as deep as the belt now worn. Potions a smaller belt has no room for fall to the floor around the hero, as
   * D2 drops what a swapped belt can't hold. Akara's (HOR-3298) have no picture on the floor: they're lost.
   */
  private fitBelt() {
    const { belt, player } = this.world;
    if (!belt || this.runOver) return;
    const spilled = resize(belt, beltRows(this.equippedOf(player.cls).belt?.base)).filter((kind) => kind === 'potion' || kind === 'rejuvenation' || kind === 'mana');
    spilled.forEach((kind, i) => {
      const angle = (i / spilled.length) * Math.PI * 2;
      spawnPickup(this.world, kind, player.x + SimMath.cos(angle) * 40, player.y + SimMath.sin(angle) * 40, 0);
    });
  }

  /** Re-dresses the hero in the equipped gear, mid-run or in town; it keeps its old look until the new layers load. */
  private async dressHero() {
    const version = ++this.lookVersion;
    const look = await loadHeroLook(this.kit, this.equippedOf(this.kit.id));
    if (!look || version !== this.lookVersion) return;
    this.heroLook = look;
    keepOnly(look);
  }

  /** Charsi's ranks each hero was made with (makePlayer), as a run applies them: what the camp's hero lacks (HOR-2206). */
  private ranksMadeWith = new WeakMap<Player, Partial<Record<PowerUpId, number>>>();

  /**
   * The camp's hero given what was bought at Charsi's since the camp stood her (HOR-2206): her store puts a rank on a
   * run's hero alone, past Baal, so the camp's character screen kept showing the Magic Find she had before. Every
   * ware's effect adds by rank, so the difference is what was bought (as applyBoughtRank). Past Baal the store has put
   * it on already: then only what she has is noted.
   */
  private catchUpRanks(p: Player) {
    const made = this.ranksMadeWith.get(p);
    if (!made) return;
    for (const id of POWER_UP_IDS) {
      const now = rankState(this.save, id).effective;
      const had = made[id] ?? 0;
      if (now <= had) continue;
      if (!this.baalSlain) POWER_UPS[id].apply?.(p, now - had);
      made[id] = now;
    }
  }

  /**
   * The charges `item` has left this run, for its box (HOR-3570, gearSkills.ts chargesLeft): her worn gear spends them
   * together. Unset for what the mercenary wears, whose charges cast nothing: his box reads them full.
   */
  private chargesLeftOn(item: Item): ChargesLeft | undefined {
    const his = this.mercOf(this.kit.id)?.record.worn;
    if (his && Object.values(his).includes(item)) return undefined;
    const worn = Object.values(this.gearOn).filter((on): on is Item => !!on);
    return (stat, charges) => chargesLeft(this.world, item, worn, stat, charges);
  }

  /** The run's hero on the character screen, or between runs (`inRun` false) what a run as `cls` starts with. */
  private characterView(inRun: boolean, cls: ClassName = this.kit.id, stash = !inRun): CharacterView {
    // In the camp, the hero standing there (HOR-1428): her level, build and stats as the camp made her (layCamp), and
    // what she's bought at Charsi's since (HOR-2206).
    const live = inRun || (!!this.camp && this.world?.player.cls === cls);
    if (live && !inRun) this.catchUpRanks(this.world.player);
    // Elsewhere between runs, show what the next run starts with rather than the last run's passives.
    const p = live ? this.world.player : this.makePlayer(this.world?.player.sprite ?? new HeroView(), cls);
    // Between runs, what every run of the class starts with: no skill, only Attack (HOR-420).
    const learned: Learned = live ? this.build : { skills: [], passives: {} };
    const level = live ? p.level : nextHeroLevel(this.save, p.cls);
    const numbers = this.sheetNumbers(p, learned, live);
    return {
      className: ROSTER.find((c) => c.id === p.cls)?.name ?? p.cls,
      ...numbers,
      // HOR-222: what an item would change, worn in its slot (or `slot`, held over it).
      preview: (item, slot) => this.previewGear(p, learned, live, item, slot),
      // D2's unspent stat points and their "+" (HOR-389), in the run, and in the camp on the hero standing (HOR-2900).
      ...((inRun || (live && this.campStands())) && this.build.unspent ? { points: { unspent: this.build.unspent, spend: (a: Attribute, count: number) => this.command('spend', a, count) } } : {}),
      // A Lam Esen's Tome being read takes their place (HOR-1636): its five, one click putting them all on an attribute.
      ...(this.tomeRead?.cls === p.cls ? { points: { unspent: QUEST_GIFTS.tome, step: QUEST_GIFTS.tome, spend: (a: Attribute) => this.command('tome', a) } } : {}),
      salePrice: (item) => charsiPays(this.save, item),
      // In the run, the charges each of her items has left (HOR-3570); none of his: a hireling's cast nothing.
      ...(inRun && { chargesLeft: (item: Item) => this.chargesLeftOn(item) }),
      // A Codex says when it can't be read: the class has every point (readCodex).
      copyLine: (item) =>
        questItemKind(item) === 'codex' ? (modPoints(this.save, p.cls).total >= MAX_MOD_POINTS ? `You have all ${MAX_MOD_POINTS} Skill Modifier Points. Keep it for another hero` : null) : copyLine(this.save, p.cls, item),
      // Whether the Uniques tab keeps one of a unique's name (HOR-3143), on its box.
      collection: (item) => collectionLine(this.save, item),
      cls: p.cls,
      // Her items read at her level (HOR-4352): elsewhere between runs the level her next run starts at, not the fresh
      // player's 1, which read a level 99's Bul-Kathos' Wedding Band as +0 to Life.
      level,
      equipped: this.equippedOf(p.cls),
      inventory: settle(this.inventoryOf(p.cls), INVENTORY).placements,
      // Her Charms window (HOR-1367), and what its charms give.
      charms: settle(gridItems(this.save, p.cls, 'charms'), CHARMS).placements,
      charmLines: charmTotalsLines(charmsOf(this.save, p.cls), p.cls, level),
      // The stash between runs, as D2's is in town (HOR-145), and at the act's smith (HOR-489): the hero's personal tab
      // and the shared ones (HOR-405).
      stash: stash ? this.stashView(p.cls) : null,
      held: this.save.cursor?.cls === p.cls ? this.save.cursor.item : null,
      // The Charms window's cells light red under what its drop refuses (HOR-6129, putCharm).
      refusesCharm: (item, swap) => !!charmRefusal(this.save, p.cls, item, swap),
      icon: (item) => itemIcon(this.art.items, item),
      socketIcon: socketIcon(this.art.items),
      runeIcon: (rune) => runeIcon(this.art.items, rune),
      // Whether her runs count (HOR-2926), on the stats panel's stone while no stat points wait there. Online alone, where
      // the server's board is (HOR-8743, a player on the beta): offline play has no leaderboard (HOR-7493), so an edited or
      // imported offline save was told its runs don't rank, when no offline run ranks.
      runs: onlinePage() ? standingMarks(this.standing(p.cls, live), p.cls) : [],
      // Tyrael's wings, once they're the save's (HOR-3194): their button, lit while she wears them.
      ...(wingsGranted(this.save) && { wings: { worn: wingsWorn(this.save, p.cls), picture: this.wingsPicture } }),
      // The keys in the inventory's corner (HOR-6490), the save's, once her class's Terror tiers are open; the essences'
      // counts beside them (HOR-8315), and the corner shown too once the save holds an essence.
      ...((terrorOf(this.save, p.cls) || essenceStacks(this.save).length > 0) && { keys: keyRow(this.save), essences: essenceRow(this.save) }),
    };
  }

  /**
   * Whether `cls`'s runs count on the leaderboard, and why not (HOR-2926, saveCheck.ts standing): her stat points as the
   * run's hero stands while `live` out of the camp, else as her save keeps her (the camp's hero too).
   */
  private standing(cls: ClassName, live: boolean): Standing {
    // In the camp, as the save keeps her (HOR-3128): the camp's build is its hero as last stood, and after Akara's
    // re-draft it stood her old one until the camp stood her again, which a screen opened meanwhile skipped.
    return standing(this.save, cls, live && !this.camp && this.world?.player.cls === cls ? this.build : (campSelf(this.save, cls)?.build ?? null));
  }

  /** The stash's tabs as `cls` sees them (HOR-405): the one open, what lies on each, and the Uniques tab's (HOR-846). */
  private stashView(cls: ClassName): StashView {
    const tabs = Object.fromEntries(STASH_TABS.map((tab) => [tab, settle(stashTab(this.save, cls, tab), STASH).placements])) as StashView['tabs'];
    // What the Collect button would put in, from her inventory alone (HOR-8407), and the twins a kept card offers to swap
    // (HOR-3896), from her inventory and every tab she reaches.
    const carried = this.inventoryOf(cls);
    const reach = [...carried, ...STASH_TABS.flatMap((tab) => stashTab(this.save, cls, tab))];
    // A phone's Move button (HOR-2256): what came from the stash goes to the inventory, anything else to the stash.
    const held = this.save.cursor?.cls === cls ? this.save.cursor : null;
    const heldGoes = held ? (heldFromStash(held.from) ? 'inventory' : 'stash') : undefined;
    // Her gear sets (HOR-8608), in the camp alone: a smith's mid-run stash has none, so no run's replay meets one.
    const gearSets = this.camp ? gearSetsOf(this.save, cls).map((set) => (set ? setSize(set) : null)) : undefined;
    return { open: this.openStashTab(cls), tabs, uniques: uniquesKept(this.save), collect: toCollect(this.save, carried).length, gems: inventoryJewels(this.save, cls).length, better: betterTwins(this.save, reach), filter: this.save.lootFilter, heldGoes, ...(gearSets && { gearSets }) };
  }

  /**
   * The stash's tab open for `cls`: the last one opened while Charsi's window is up, else the hero's personal tab, or
   * with nothing on it the first shared tab something lies on (an old save's stash, HOR-405).
   */
  private openStashTab(cls: ClassName): StashPage {
    return (this.stashTab ??= firstStashTab(this.save, cls));
  }

  /**
   * The run's hero's D2 maximum mana (mana.ts) and the Faster Cast Rate her gear's mana makes (items.ts gearMana), for
   * the blue globe and its hover (HOR-540). Her Energy as the character screen counts it: the class's, the run's points
   * (Charsi's among them), the gear's at her level and her Tomes' (HOR-2097). Battle Orders' share while it's on her
   * (HOR-6031, mana.ts lendMana).
   */
  private heroMana(p: Player): { maxMana: number; manaCastRate: number } {
    const gifts = cainGifts(this.save, p.cls).attributes;
    const points = this.build.attributes.energy + gifts.energy;
    const shown = this.manaShown;
    const lent = lentManaPercent(p);
    if (shown.gear !== this.gearOn || shown.charms !== this.charmsOn || shown.level !== p.level || shown.energy !== points || shown.lent !== lent) {
      const start = CLASS_ATTRIBUTES[p.cls];
      const energy = attributesOf(start, this.build.attributes, levelledTotals(gearTotals(this.gearOn, this.charmsOn), p.level), gifts).energy;
      const gear = gearMana(this.gearOn, p.level, this.charmsOn);
      const max = heroMaxMana(p, energy, gear);
      const fuel = { max, base: maxMana(p.cls, p.level, energy), percent: gear.percent, regen: gear.regen, leech: gear.leech, afterKill: gear.afterKill };
      Object.assign(shown, { gear: this.gearOn, charms: this.charmsOn, level: p.level, energy: points, lent, max, fcr: gear.fcr, fuel });
    }
    // With ?mana (HOR-570) the globe holds what the pool holds, and drains as she casts past base.
    const pool = this.world?.mana;
    // Without it, Energy Shield's spending (HOR-2255, World.shield) drains the globe by its pool's share.
    const shield = pool ? undefined : this.world?.shield;
    const mana = pool ? pool.mana : shield && (shown.max * shield.mana) / Math.max(1, shield.max);
    return { maxMana: pool ? pool.max : shown.max, manaCastRate: shown.fcr, ...(mana !== undefined && { mana }) };
  }

  /**
   * Terror's Vitality (HOR-5902, life.ts keepTerrorVitality): in a tier run, her Vitality past her class's as the
   * character screen counts it (the run's points, her gear's at her level, her Tomes') gives twice its life. Read again
   * only as one of them changes.
   */
  private keepVitality(world: World) {
    const p = world.player;
    const shown = this.vitalityShown;
    const terror = terrorCaps(world);
    const points = this.build.attributes.vitality;
    if (shown.player === p && shown.gear === this.gearOn && shown.charms === this.charmsOn && shown.level === p.level && shown.points === points && shown.terror === terror) return;
    Object.assign(shown, { player: p, gear: this.gearOn, charms: this.charmsOn, level: p.level, points, terror });
    const start = CLASS_ATTRIBUTES[p.cls];
    const vitality = attributesOf(start, this.build.attributes, levelledTotals(gearTotals(this.gearOn, this.charmsOn), p.level), cainGifts(this.save, p.cls).attributes).vitality;
    keepTerrorVitality(p, vitality - start.vitality, terror);
  }

  /** A frame of the overdrive pool (HOR-570, overdrive.ts): its fuel from her gear, level and Warmth, and its refill. */
  private stepMana(world: World, dt: number) {
    const player = world.player;
    this.heroMana(player);
    stepOverdrive(world, dt, this.manaShown.fuel, player.passiveLevels?.warmth ?? 0, skillsAtWork(this.build.skills));
  }

  /**
   * The character screen's stats and skill damage for hero `p` wearing `worn` (HOR-222). D2's attributes: the class's
   * starting ones plus the run's points (HOR-120), which start with Charsi's (HOR-123), plus gear's +Strength,
   * +Dexterity, +Vitality and +Energy (HOR-127, HOR-164), plus Lam Esen's Tomes' (HOR-2097); and gear's D2 weapon
   * properties, added up (HOR-227).
   */
  private heroNumbers(p: Player, learned: Learned, worn: Equipped, inRun: boolean): HeroNumbers {
    const start = CLASS_ATTRIBUTES[p.cls];
    const points = inRun ? this.build.attributes : startingAttributes(this.save);
    // What of it works at her level (HOR-451), and her Charms window's (HOR-1367).
    const charms = this.charmsFor(p.cls);
    const totals = gearTotals(activeGear(worn, p.level, p.cls), charms);
    // Vitality with its per-level share at the hero's level (HOR-365), and the class's Tomes read (HOR-2097).
    const attributes = attributesOf(start, points, levelledTotals(totals, p.level), cainGifts(this.save, p.cls).attributes);
    // D2's Mana box, as the globe has it (heroMana): what this gear, Energy and Battle Orders make it, full but for ?mana's pool.
    const gear = gearMana(activeGear(worn, p.level, p.cls), p.level, charms);
    const max = heroMaxMana(p, attributes.energy, gear);
    const pool = inRun ? this.world?.mana : undefined;
    const mana = { now: pool ? pool.mana : max, max: pool ? pool.max : max, fcr: gear.fcr };
    // Her resistances after what combat lowers them by (combat.ts resistPenaltyOf): in a run its world's difficulty and
    // the Conviction she stands in, at the campfire the difficulty she'd play.
    const world = inRun && this.world ? this.world : { difficulty: this.difficulty };
    // The gold she carries in a run, the bank and the run's gold not yet in it (HOR-4345, RunGold.carried).
    const gold = inRun ? this.purse.carried(this.save, this.world) : this.save.gold;
    const sheet = { attributes, start, gear: gearProperties(totals, p.level), gold, mana };
    const read = () => heroNumbers(p, learned, { ...sheet, resistPenalty: (element) => resistPenaltyOf(world, element), terror: inRun && terrorCaps(this.world) });
    return inRun ? this.besideMerc(p, learned, read) : read();
  }

  /**
   * `read` of the run's or the camp's hero with her hireling's auras that lift her (HOR-8288), as he stands by her in a
   * run (merc.ts standingAuras, classes/paladin.ts liftBeside): his Might is on her within a second of every run, and the
   * camp, where none stands, read a beta Barbarian's damage at 40% of his run's. D2's character screen counts a
   * hireling's aura while he stands by, in town too. In a run his own stand on the field (World.merc), and the sheet
   * reads what's there: none added. None from a hireling who lies dead, as he waits out the run.
   */
  private besideMerc<T>(p: Player, learned: Learned, read: () => T): T {
    const merc = this.world?.merc ? null : activeMerc(this.save, p.cls);
    if (!merc || merc.record.dead || !BUILT.includes(merc.type)) return read();
    const off = liftBeside(p, standingAuras(merc.type, mercLevelWith(merc.type, p.level), merc.record.picks, merc.record.worn, mercWares(this.save)));
    syncPassives(p, learned.passives);
    try {
      return read();
    } finally {
      off();
      syncPassives(p, learned.passives);
    }
  }

  /** The totals the run's (or the camp's) hero has on now, what refreshGear takes off next (gearOnTotals, HOR-6221). */
  private wornTotals(): StatTotals {
    return this.gearOnTotals ?? gearTotals(this.gearOn, this.charmsOn);
  }

  /**
   * The character screen's numbers for hero `p` as she wears her gear (HOR-222). The run's and the camp's hero (`live`)
   * is read through withGear with her gear in place of itself, the very read a preview makes of an item (previewGear),
   * so the two agree: the screen holds the run, and gear put on there has its stats on her at once (refreshGear) but its
   * auras only from the next frame played, so a Dream put on read without its Holy Shock, where its preview had it, and
   * one taken off still with it (HOR-8189). withGear wears them for the read, as the next frame will, and puts her back.
   */
  private sheetNumbers(p: Player, learned: Learned, live: boolean): HeroNumbers {
    const worn = this.equippedOf(p.cls);
    if (!live) return this.heroNumbers(p, learned, worn, false);
    const on = this.wornTotals();
    return withGear(p, on, on, () => this.heroNumbers(p, learned, worn, true), this.build.passives);
  }

  /**
   * The hero's numbers with `item` worn in `slot` (by default where equipping puts it), what it takes off besides
   * coming off, by the same rules wearing it follows (wearable); or why it can't be worn (another class's). Null where
   * it doesn't go. In a run the hero's stats are swapped as a real change of gear swaps them, read, and put back
   * (withGear).
   */
  private previewGear(p: Player, learned: Learned, inRun: boolean, item: Item, at?: EquipSlot): GearPreview | null {
    const cls = p.cls;
    const equipped = this.equippedOf(cls);
    const slot = at ?? equipSlotFor(item, equipped, cls);
    if (!fitsSlot(item, slot, cls) || equipped[slot] === item) return null;
    if (!canEquip(item, cls)) return { refused: "Your class can't use this" };
    const worn: Equipped = { ...equipped, [slot]: item };
    for (const s of displacedBy(item, equipped, cls, slot)) delete worn[s];
    if (inRun) {
      const on = gearTotals(activeGear(worn, p.level, cls), this.charmsOn);
      // What she has on comes off, as refreshGear takes it off (HOR-8189: the screen's own read is the same swap).
      return { numbers: withGear(p, this.wornTotals(), on, () => this.heroNumbers(p, learned, worn, true), this.build.passives) };
    }
    return { numbers: this.heroNumbers(this.makePlayer(p.sprite, cls, worn), learned, worn, false) };
  }

  /** Esc in a run: D2's in-game menu over the paused game, or the plain pause card without D2's art (HOR-97). */
  /**
   * The display has gone (display.ts) or come back: gone, the run in play holds with nothing over it (now, or as it
   * comes into play out of the loading screen); back, it goes on, or waits for the player's tap.
   */
  holdForDisplay(held: boolean) {
    this.displayHeld = held;
    if (held) return this.holdQuietly();
    const way = this.displayHold.release(performance.now() / 1000, document.hidden);
    if (this.state !== 'paused' || !this.inRun) return;
    // Back within a moment, the run goes on as it was (HOR-900). Otherwise it waits on the back screen, its tap the
    // player's to take it up (HOR-4230), the same over a pause of the player's own or a hidden page's: the Esc menu up
    // then is drawn on a canvas the loss may have taken, an iPhone's "the pause won't lift" (HOR-4185).
    if (way === 'resume') this.resume();
    else showDisplayBack(() => this.resume());
  }

  /**
   * The run in play holds while the display is gone, with no menu: the Esc menu coming up unasked took a phone player's
   * next tap, and SAVE AND EXIT left the run (HOR-900).
   */
  private holdQuietly() {
    if (this.displayHold.hold(this.state === 'playing', performance.now() / 1000)) {
      this.state = 'paused';
      this.syncRunActive();
    }
  }

  /**
   * Whether the lost display's reload (display.ts) goes back into the run: one is under way (not yet ended or left) and
   * saved to resume (HOR-314; a fresh Act I once the hero has levelled, HOR-765). Otherwise, or at the menus, it reloads
   * to the title.
   */
  reloadResumes() {
    return this.purse.running && this.savedAct() > 0;
  }

  /** The act the run under way is saved at (runSave.ts), or 0 while it has no saved run (a fresh Act I at level 1). */
  private savedAct(): number {
    return this.runSaver.act > 0 && savedRun(this.save, this.kit.id, this.whose) !== null ? this.runSaver.act : 0;
  }

  /**
   * The hero as she stands into her saved run (runSave.ts checkpoint, HOR-765), in memory, during a run in play or held
   * by its screens: not on the way between acts, whose start is saved as it comes in, nor once the run has ended or Baal
   * has fallen. Whether it changed; the caller writes the save.
   */
  private checkpointRun(): boolean {
    // A ?terror= test run is never saved (HOR-558).
    if (!this.purse.running || !this.inRun || this.state === 'dead' || this.offRecord) return false;
    return attempt('run checkpoint', () => this.runSaver.checkpoint()) ?? false;
  }

  /**
   * The lost display's notice is reloading the page: the run goes on after it from its saved act start, the hero as she
   * stands now, as CONTINUE would. Its gold is banked as the page goes (pagehide, HOR-322), as a closed tab's is.
   */
  reloadIntoRun() {
    if (this.checkpointRun()) writeSave(this.save, true);
    if (!this.reloadResumes()) return;
    // A tier run goes on after the reload, not abandoned (HOR-558).
    if (this.world.terror) {
      tierLeft(this.save, this.kit.id);
      writeSave(this.save, true);
    }
    continueAfterReload(this.kit.id);
  }

  /**
   * Switches to the other save (HOR-3532, modeSwitch.ts), out of a run: the save written, the stored mode set, and the
   * page reloaded into `to`'s camp under D2's loading screen, so nothing in memory crosses. Going to Hardcore is refused
   * where it can't hold (`refused`), and on Safari outside a Home Screen app warns first (`warning`) till it's asked again
   * `warned`. `busy` in a run. The Dark Wanderer's menu calls it (HOR-3538); in a dev build the console's `game` does.
   */
  switchMode(to: SaveMode, warned = false): ModeSwitchAnswer {
    if (to === saveMode()) return 'here';
    if (this.purse.running) return 'busy';
    if (to === 'hardcore') {
      const refused = hardcoreRefusal();
      if (refused) return { refused };
      const warning = hardcoreWarning();
      if (warning && !warned) return { warning };
    }
    this.putBack();
    writeSave(this.save, true);
    return reloadInto(to) ? 'switching' : { refused: HARDCORE_CLOSED_LINE };
  }

  private pause() {
    // A run the lost display holds is the player's to pause now (Esc, the Pause button, the page hidden): its menu comes up.
    if (this.state === 'paused' && this.displayHold.claim()) return this.showMenu();
    // The camp's (HOR-1129): nothing to save, its EXIT the main menu; not while it changes heroes (HOR-1223).
    if (this.state === 'camp') {
      if (!this.swapping) this.campMenu();
      return;
    }
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.syncRunActive();
    // The hero as she stands is the saved run's (HOR-765): what the menu's line says SAVE AND EXIT keeps, and what a tab
    // killed from here resumes.
    if (this.checkpointRun()) writeSave(this.save);
    this.showMenu();
  }

  /** D2's Esc menu over the paused run. */
  private showMenu() {
    this.exitAsked = false;
    const actions = { exit: () => this.saveAndExit(), resume: () => this.resume() };
    if (this.frontend) this.frontend.gameMenu(actions, this.saveNote(), this.onlineMenuLines());
    else this.hud.showPause(actions, this.saveNote());
  }

  /**
   * The run's damage by source (HOR-2583) for the death and victory screens (frontend/damageTable.ts): each source's
   * damage, share and damage a second over the run's time played, the most damage first.
   */
  private runTable(): TableLine[] {
    const { world } = this;
    return namedLines(meterLines(world.meter, world.time), (id) => this.build.skills.some((s) => s.id === id)).map(({ name, color, damage, share, dps }) => ({ name, color, damage, share, dps }));
  }

  /** What SAVE AND EXIT keeps, under the Esc menu's lines (HOR-529, runSave.ts exitNote). */
  private saveNote(): string {
    if (this.training) return TRAINING_EXIT_NOTE;
    // Tools of the Trade's run is never kept (runSave.ts, HOR-8740): leaving loses the craft, said as such.
    // Once The Smith has fallen the item is recorded (HOR-8808): offline hers or Charsi's, online Charsi's once proven.
    if (this.world?.craft && !this.world.craft.won && !this.won) return CRAFT_EXIT_NOTE.text;
    // Past the last boss (HOR-965), the win is kept already, and the hero with it: what his screen would say of her.
    const won = this.won;
    if (won?.kind === 'tier') return openedLine(won);
    if (won?.kept) return keptLine(this.kit.name, this.level, won.kept.next);
    if (won?.terror) return terrorKeptLine(this.kit.name, this.level);
    const run = this.savedAct() > 0 ? savedRun(this.save, this.kit.id, this.whose) : null;
    // A tier run's (HOR-558): CONTINUE starts its tier over, and leaving any other way is a death.
    if (run?.run.terror) return tierExitNote(run.run.terror, continueLevel(run));
    // The Siege's (HOR-8155): CONTINUE starts its act over at the clock it was left at (HOR-8617), or past a fallen boss
    // goes on through his first red portal with no treat.
    if (run?.run.siege) {
      const name = run.run.siege.infernal ? INFERNAL_NAME : SIEGE_NAME;
      if (this.runSaver.bossDown) return `CONTINUE goes on into Act ${ACTS[run.act - 1].numeral} of ${name}, at level ${continueLevel(run)}.`;
      return `CONTINUE starts this act of ${name} over, at level ${continueLevel(run)}.`;
    }
    return exitNote(run && { act: ACTS[run.act - 1].numeral, level: continueLevel(run) });
  }

  private resume() {
    if (this.state !== 'paused') return;
    this.exitAsked = false;
    this.displayHold.claim();
    hideDisplayBack();
    this.state = this.camp ? 'camp' : 'playing';
    this.syncRunActive();
    this.frontend?.hide();
    this.hud.hidePause();
    this.onlinePauseWarn();
    this.showUnranked();
    // Whatever silenced the sound effects while the run waited, they come back with it (HOR-770).
    wakeAudio();
  }

  /**
   * D2's Save and Exit Game: the main menu comes up, and the hero's CONTINUE at the campfire starts the run over at the
   * act it was in (HOR-314), with the hero as she stood as the menu came up (pause's checkpoint, HOR-765). Its gold is
   * banked now, as on death (a saved run holds none, so it's never counted twice; what went in as the page was hidden
   * isn't banked again, HOR-322), and its gear was kept as it was picked up. A run left early sets no best time;
   * resumed, its clock goes on from the act's start. Left in a fresh Act I at level 1, there's no run to continue: the
   * hero's next one starts there anyway.
   */
  private saveAndExit() {
    if (this.state !== 'paused') return;
    // The training ground (HOR-3185) has nothing to save or lose: back to the camp at once.
    if (this.training) return this.leaveTraining();
    // Pressed again while its popup is up (a tool's second call): the popup's own way out.
    if (this.exitAsked) return this.leaveRun();
    // What the player would lose, said in D2's popup before anything is left (HOR-591): a save the browser won't store,
    // Act I, which keeps nothing, or the levels gained since the act began (HOR-2392), asked once. The Esc menu's own
    // line says it too.
    const note = this.exitWarning();
    // Into the diagnostics again as it matters (the first refusal may have scrolled out), for a REPORT sent from here.
    if (!saveWritable()) diagnostics.note('error', 'save: Save and Exit Game with the save refused');
    // Always asked (HOR-2313): with nothing to warn of it left at once, and a misclick on the menu ended the run.
    this.exitAsked = true;
    const actions = { exit: () => this.leaveRun(), resume: () => this.resume() };
    if (this.frontend) this.frontend.exitNote(note ?? leaveNote(this.saveNote()), actions, note ? 'EXIT ANYWAY' : 'SAVE AND EXIT');
    else this.hud.confirmExit(actions);
  }

  /** SAVE AND EXIT GAME's popup is up (HOR-2313): until RETURN TO GAME, or the Esc menu showing again. */
  private exitAsked = false;

  /**
   * What SAVE AND EXIT GAME has to say before it leaves: the save written now (as it stands; leaving writes it again)
   * and refused, or the run with nothing saved (a fresh Act I at level 1), whose next run starts anew. Null when the run
   * is saved and stored.
   */
  private exitWarning(): SaveNote | null {
    if (this.world?.craft && !this.world.craft.won && !this.won) return CRAFT_EXIT_NOTE;
    this.checkpointRun();
    // Past the last boss (HOR-965) nothing is left to lose: the win and the hero were kept as he fell.
    return exitWarning(writeSave(this.save, true), this.won ? ACTS.length : this.savedAct(), this.won ? null : this.leaveCost());
  }

  /** The standing SAVE AND EXIT last asked about (HOR-2392), so it asks once: again from there, it leaves at once. */
  private leaveAsked: string | null = null;

  /**
   * What leaving the run now costs (HOR-2392, runSave.ts LeaveCost): the level CONTINUE gives back at its act's (or
   * tier's) start, and the hero's now. Null with no run saved, or once asked at this standing.
   */
  private leaveCost(): LeaveCost | null {
    const run = this.savedAct() > 0 ? savedRun(this.save, this.kit.id, this.whose) : null;
    if (!run) return null;
    const where = run.run.terror ? { tier: run.run.terror } : { act: ACTS[run.act - 1].numeral };
    const cost: LeaveCost = { ...where, level: continueLevel(run), now: this.level };
    const standing = `${run.act}/${run.run.terror ?? 0}/${cost.level}/${cost.now}`;
    if (cost.now <= cost.level || this.leaveAsked === standing) return null;
    this.leaveAsked = standing;
    return cost;
  }

  /** Leaves the paused run for the main menu, its gold banked (saveAndExit). */
  private leaveRun() {
    if (this.state !== 'paused') return;
    if (this.training) return this.leaveTraining();
    this.syncRunActive();
    this.hud.hidePause();
    // A tier run kept for CONTINUE isn't abandoned (HOR-558); bankGold writes the save.
    if (this.world.terror) tierLeft(this.save, this.kit.id);
    // Left before a fallen boss's portal: what it would have done, through the command door, and the act's log ended
    // with it, so an online run's last batch carries it and its replay does it too (HOR-7457). Done unlogged, the world
    // the last batch claimed had the floor swept that its replay never had, and every such honest run was refused.
    if (this.won || (this.clearing && this.runSaver.bossDown)) {
      this.command('leave');
      this.finishInputLog();
    }
    this.bankGold(false);
    // SAVE AND EXIT checks a Hardcore run out (HOR-3540): D2's chickening, the act started over by CONTINUE.
    if (hardcore()) attempt('hardcore: the check-out', () => this.hcEnd());
    this.toMenu();
  }

  // ---- Hardcore's life record (HOR-3540, hcLife.ts) ----

  /**
   * Whether this run is one a Hardcore life record follows: the class's hero's, not a ?terror= test's, and not an online
   * page's. The record was the old leaderboard's (HOR-3540) and is now only kept on the save (HOR-7493): online, a Hardcore hero's
   * life is the server's (her runs' tails, the lock, her burial). Kept there, it went into the save outside any action,
   * lost its empty lists on the server and threw as her next run began, and it rode on her clears' board records, which
   * the online boards read as faulty and hid (HOR-7457).
   */
  private hcFollows() {
    return hardcore() && !this.offRecord && this.whose === 'hero' && !onlineHere();
  }

  /** A Hardcore run's check-in (reset): its ticket on her record, written. Sent to no leaderboard (HOR-7493). */
  private hcCheckIn() {
    if (!this.hcFollows()) return;
    lifeCheckIn(this.save, this.kit.id);
    writeSave(this.save, true);
  }

  /** Where the act begun is, as her record names it (life.ts WHERE): `hc-hell:3`, `hc-tier-12:1`, `hc-tier-30:cows`. */
  private hcWhere() {
    const tier = this.world.terror;
    const act = this.world.act + 1;
    return tier ? `hc-tier-${tier.tier}:${tier.cow ? 'cows' : act}` : `hc-${this.difficulty}:${act}`;
  }

  /**
   * An act begun in a Hardcore run: once a ticket on her record, written; sent to no leaderboard (HOR-7493). A run gone
   * on past its end (Baal's fall, into the next difficulty) checks in first: it's a new run.
   */
  private hcActBegan() {
    if (!this.hcFollows()) return;
    const cls = this.kit.id;
    if (!this.save.lives?.[cls]?.ticket) this.hcCheckIn();
    if (lifeAct(this.save, cls, this.hcWhere())) writeSave(this.save, true);
  }

  /** A Hardcore run's exit: SAVE AND EXIT, or a tier's time limit. Written; sent to no leaderboard (HOR-7493). */
  private hcEnd() {
    if (!this.hcFollows()) return;
    if (lifeEnd(this.save, this.kit.id, 'x')) writeSave(this.save, true);
  }
}

/** Drops dead entries in place, keeping order. */
/**
 * The fresh start (HOR-1053, START OVER on its offer): the save wiped, the old one kept aside, then the page loaded again,
 * so nothing of it stays in memory and the game opens as a new player's.
 */
function startFresh(save?: Save) {
  // A save with D2R's Warlock on a game without the Warlock is never wiped here (HOR-4429, meta.ts warlockKept), checked
  // before Hardcore's burial below, which writes its graves on its own (Codex review 6). The page loads again as ever, and
  // the main menu's note says why (WARLOCK_HELD_NOTE).
  if (warlockKept()) {
    leaveOnPurpose(() => location.reload());
    return;
  }
  // Hardcore's buries every living hero first (HOR-3537, hardcoreDeath.ts buryAll), each written as a death is: never a
  // way out of a bad spot. Its dead go on into the new save.
  const old = saveMode() === 'hardcore' ? (save ?? loadSave(rememberedClass() ?? 'sorceress')) : null;
  const fallen = old ? buryAll(old) : undefined;
  // Their deaths waiting for the leaderboard go on too (HOR-3540), and are sent now as each death is.
  startOver(fallen, old?.lifeOut, old?.lifeCalls);
  leaveOnPurpose(() => location.reload());
}

function compact<T extends { dead: boolean }>(list: T[]) {
  let kept = 0;
  for (const item of list) if (!item.dead) list[kept++] = item;
  list.length = kept;
}

/** A run's end screen whose MAIN MENU leads to the Rogue Encampment (HOR-1129): that line, and Esc's in its hint, say so. */
function campEnding(view: GameOverView): GameOverView {
  const hint = (view.hint ?? "Enter: play again - T: Charsi's wares - Esc: main menu").replace('Esc: main menu', 'Esc: Rogue Encampment');
  const ways = view.ways?.map((way) => (way.key === 'menu' && way.label === 'MAIN MENU' ? { ...way, label: 'ROGUE ENCAMPMENT' } : way));
  return { ...view, hint, ...(ways ? { ways } : { menuLine: 'ROGUE ENCAMPMENT' }) };
}

/**
 * What each worn item holds in its sockets (HOR-6221), slot by slot: refreshGear's same items with other jewels, put in
 * or replaced in place. Compared by the jewels themselves, not by the totals they give: a left hand's weapon keeps its
 * own totals apart from the right's (leftHandTotals), so the right's could read the same.
 */
function socketsWorn(gear: Equipped): string {
  return Object.entries(gear)
    .filter(([, item]) => item?.socketed?.length)
    .map(([slot, item]) => `${slot}:${item!.socketed!.map((jewel) => jewel.id).join(',')}`)
    .sort()
    .join(' ');
}

/**
 * Where a retired copy stood (HOR-2277), for Akara's list: her saved run's difficulty or tier, else her kept one's (where
 * she stood between runs), else the hardest she had reached: "Terror 7", "Hell", "Nightmare", "Normal".
 */
function retiredWhere(copy: RetiredHero): string {
  const at = copy.run ?? copy.kept;
  if (at) return at.run.terror !== undefined ? tierName(at.run.terror) : DIFFICULTY_NAMES[at.difficulty];
  if (copy.reached.terror) return tierName(copy.reached.terror.open);
  return DIFFICULTY_NAMES[copy.reached.unlocked ?? 'normal'];
}

/** The level a class's hero stands at between runs (HOR-1132): campSelf's, or null for a new hero (level 1). */
function heroLevel(save: Save, cls: ClassName): number | null {
  return campSelf(save, cls)?.run.level ?? null;
}

/** What the campfire says of a hero's saved run (HOR-314): its act, difficulty and level, or null with none. */
function savedRunView(run: SavedRun | null) {
  return run && { act: ACTS[run.act - 1].numeral, difficulty: run.run.terror ? tierName(run.run.terror) : DIFFICULTY_NAMES[run.difficulty], level: continueLevel(run) };
}

/**
 * The campfire's line under `cls`'s name (HOR-687): D2's title for its hardest Baal, in the game's language, and its best
 * Terror tier when it has one the score doesn't show (terrorView: no hero kept for the tiers). Null before any Baal.
 */
function titleLine(save: Save, cls: ClassName): string | null {
  const title = heroTitle(save, cls);
  if (!title) return null;
  const best = bestTier(save, cls);
  return best > 0 && !keptHero(save, cls) ? `${trTitle(title)} · ${bestTierLine(best)}` : trTitle(title);
}

/**
 * What the campfire shows of `cls`'s Terror tiers (HOR-558): its TERROR button, the panel's two lines (the tier and its
 * monster level; the kept hero and the best tier), each offer's button, and the score under the hero's description.
 * Null while they aren't open, or with no hero kept for them.
 */
function terrorView(save: Save, cls: ClassName): TerrorView | null {
  const record = terrorOf(save, cls);
  const hero = keptHero(save, cls);
  if (!record || !hero) return null;
  const name = kitFor(cls)?.name ?? cls;
  const shown = offersShown(save, cls, record);
  const offers = shown.map(({ offer }) => offer);
  return {
    button: terrorButton(record),
    line: tierLine(record.open),
    hero: `Your level-${hero.run.level} ${name} · ${bestTierLine(record.best)}`,
    // Wirt's Leg turns one into the Moo Moo Farm (HOR-551); a key set adds a Pandemonium level's row (HOR-6176) and an
    // organ set Uber Tristram's (HOR-6185), under the three offers (HOR-8160).
    offers: offers.map((offer: TerrorOffer) => offerLabel(offer)),
    rows: shown.map(({ row }) => row),
    affixes: offers.map((offer: TerrorOffer) => offerAffixes(offer)),
    pay: offersPay(offers),
    score: `${tierName(record.open)} · ${bestTierLine(record.best)}`,
  };
}

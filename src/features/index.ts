import { qualityFeature } from './quality';
import { speedFeature } from './speed';
import type { Feature } from './types';
import { volumeFeature } from './volume';

/**
 * Feature implementations, loaded by the content script only. Earlier features win
 * when two use the same wheel modifiers.
 */
export const FEATURE_IMPLEMENTATIONS: Feature[] = [speedFeature, volumeFeature, qualityFeature];

import { speedFeature } from './speed';
import type { Feature } from './types';

/** Feature implementations, loaded by the content script only. */
export const FEATURE_IMPLEMENTATIONS: Feature[] = [speedFeature];

import { registerMessages } from '../index';
import common from './common';
import insights from './insights';
import phone from './phone';
import runtime from './runtime';
import settings from './settings';
import shell from './shell';
import todos from './todos';
import windows from './windows';

// One file per area, so several people (or tools) can translate in parallel without clashing.
for (const bundle of [common, shell, settings, insights, todos, phone, windows, runtime]) registerMessages(bundle);

// The packed art as the bundler puts it into the script: data addresses, no files.

import atlas from '../art/atlas.json';
import page1 from '../art/atlas-1.png?inline';
import { unpackArt } from './art.js';

export const loadArt = () => unpackArt(atlas, [page1]);

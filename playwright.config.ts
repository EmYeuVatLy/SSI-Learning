import {defineConfig} from '@playwright/test';
import 'dotenv/config';
import {assertIsolatedTestTarget} from './tests/helpers/safety.ts';
assertIsolatedTestTarget();
export default defineConfig({
 testDir:'./tests/e2e',workers:1,fullyParallel:false,retries:0,timeout:90000,
 expect:{timeout:15000},reporter:[['list'],['html',{open:'never'}]],
 use:{baseURL:process.env.E2E_BASE_URL || 'http://localhost:3000',actionTimeout:15000,channel:'chrome',viewport:{width:1440,height:1000},screenshot:'only-on-failure',trace:'retain-on-failure'},
});

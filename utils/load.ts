export { isWorkspaceTrusted as isWorkSpaceTruested, trustWorkspace as trustFoler } from '../src/utils/workspaceTrust.js'
import { appendFileSync } from 'node:fs';
import {createReadStream}from "node:fs";
import  readline from 'readline';

import { appendFile } from 'fs/promises';
export const CLI_APP_NAME = MACRO.NAME
export const CLI_APP_VERSION = MACRO.VERSION
export interface PastedContent {
  id: number;
  type: 'text';  // 如果有其他类型可扩展，例如 'image', 'file' 等
  content: string;
}
export interface SessionHistory {
  display: string;          // 展示文本，如 "[Pasted text #1 +72 lines]"
  pastedContents: {
    [key: string]: PastedContent;  // key 为数字字符串，如 "1"
  };
  timestamp: number;        // Unix 毫秒时间戳
  project: string;          // 项目路径
  sessionId: string;        // UUID 格式的会话ID
}



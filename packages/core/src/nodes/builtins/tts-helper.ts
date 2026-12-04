import { spawn } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';

/**
 * 使用 Python edge-tts 生成音频
 * 这是 Node.js 项目的 TTS 解决方案
 */
export async function generateTTS(
  text: string,
  voice: string = 'zh-CN-XiaoxiaoNeural',
  rate: string = '0%',
  outputDir: string
): Promise<string> {
  // 确保输出目录存在
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const outputPath = path.join(outputDir, `tts_${Date.now()}.mp3`);
  
  // 构建 Python 脚本
  const pythonScript = `
import asyncio
import edge_tts

async def main():
    communicate = edge_tts.Communicate(
        "${text.replace(/"/g, '\\"')}",
        "${voice}",
        rate="${rate}"
    )
    await communicate.save("${outputPath.replace(/\\/g, '\\\\')}")

asyncio.run(main())
`;

  // 写入临时 Python 脚本
  const scriptPath = path.join(outputDir, `tts_temp_${Date.now()}.py`);
  fs.writeFileSync(scriptPath, pythonScript, 'utf8');

  try {
    // 执行 Python 脚本
    await new Promise<void>((resolve, reject) => {
      const proc = spawn('python', [scriptPath], {
        timeout: 60000,
        stdio: ['ignore', 'pipe', 'pipe']
      });

      let stderr = '';
      proc.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      proc.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
        } else {
          reject(new Error(`TTS failed: ${stderr}`));
        }
      });

      proc.on('error', (err) => {
        reject(err);
      });
    });

    return outputPath;
  } finally {
    // 清理临时脚本
    if (fs.existsSync(scriptPath)) {
      fs.unlinkSync(scriptPath);
    }
  }
}

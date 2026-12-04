import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './theme.css';
import './styles/comfyui-global.css';
// 最后导入 ReactFlow 默认样式：它的 .react-flow__handle { pointer-events: none }
// 会压掉我们 global.css 里的交互热区设置。放最后是为了让 !important 规则
// 按 CSS 层叠顺序生效（同优先级下后加载者胜）。
import 'reactflow/dist/style.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

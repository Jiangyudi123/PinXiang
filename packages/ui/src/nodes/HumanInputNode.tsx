import React, { memo } from 'react';
import { NodeProps } from 'reactflow';
import NodeBase from './NodeBase';
// 这里只当类型占位用，真实结构由节点自己的 data 决定
type BaseWorkflowNode = any;

const HumanInputNode: React.FC<NodeProps> = memo((props) => {
  const node = props.data as BaseWorkflowNode;
  
  return (
    <div style={{ padding: '4px' }}>
      <NodeBase 
        node={node} 
        isSelect={props.selected}
      />
    </div>
  );
});

HumanInputNode.displayName = 'HumanInputNode';

export default HumanInputNode;

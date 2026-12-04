import { memo, useState } from 'react';
import SmoothEdge from "./SmoothEdge.tsx";
import { getDataTypeColor, getDataTypeLabel } from '../utils/datatype-colors';

export const ColoredSmoothEdge = memo(
  ({
    id,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    style = {},
    markerEnd,
    data,
  }: any) => {
    // 从 edge data 中获取数据类型
    const dataType = data?.dataType || data?.type || 'TEXT';
    const color = getDataTypeColor(dataType);
    const label = getDataTypeLabel(dataType);

    return (
      <SmoothEdge
        id={id}
        sourceX={sourceX}
        sourceY={sourceY}
        targetX={targetX}
        targetY={targetY}
        sourcePosition={sourcePosition}
        targetPosition={targetPosition}
        style={{
          stroke: color,
          strokeWidth: 2,
          ...style,
        }}
        markerEnd={{
          ...markerEnd,
          color,
        }}
        data={{ ...data, color, label }}
      />
    );
  }
);

ColoredSmoothEdge.displayName = 'ColoredSmoothEdge';

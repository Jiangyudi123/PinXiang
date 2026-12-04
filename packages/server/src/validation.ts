import { Type, Static } from '@sinclair/typebox';
import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';

/**
 * 请求体验证中间件
 * 使用 TypeBox 进行 schema 定义和验证
 */

// ========== Workflow Schema ==========
export const WorkflowSchema = Type.Object({
  id: Type.Optional(Type.String()),
  name: Type.String({ minLength: 1, maxLength: 100 }),
  description: Type.Optional(Type.String({ maxLength: 500 })),
  nodes: Type.Array(Type.Object({
    id: Type.String(),
    type: Type.String(),
    position: Type.Object({ x: Type.Number(), y: Type.Number() }),
    data: Type.Any(),
  })),
  edges: Type.Optional(Type.Array(Type.Object({
    id: Type.String(),
    source: Type.String(),
    target: Type.String(),
    sourceHandle: Type.Optional(Type.String()),
    targetHandle: Type.Optional(Type.String()),
  }))),
  version: Type.Optional(Type.String()),
  metadata: Type.Optional(Type.Record(Type.String(), Type.Any())),
});

export type WorkflowInput = Static<typeof WorkflowSchema>;

// ========== Execution Schema ==========
export const ExecuteWorkflowSchema = Type.Object({
  workflowId: Type.String({ minLength: 1 }),
  params: Type.Optional(Type.Record(Type.String(), Type.Any())),
});

export type ExecuteWorkflowInput = Static<typeof ExecuteWorkflowSchema>;

// ========== Task Schema ==========
export const CreateTaskSchema = Type.Object({
  title: Type.String({ minLength: 1, maxLength: 200 }),
  description: Type.Optional(Type.String({ maxLength: 1000 })),
  workflowId: Type.Optional(Type.String()),
  priority: Type.Optional(Type.Union([
    Type.Literal('low'),
    Type.Literal('medium'),
    Type.Literal('high'),
  ])),
});

export type CreateTaskInput = Static<typeof CreateTaskSchema>;

// ========== Asset Schema ==========
export const UploadAssetSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 200 }),
  type: Type.Union([
    Type.Literal('image'),
    Type.Literal('video'),
    Type.Literal('audio'),
    Type.Literal('document'),
  ]),
  tags: Type.Optional(Type.Array(Type.String())),
});

export type UploadAssetInput = Static<typeof UploadAssetSchema>;

// ========== Provider Config Schema ==========
export const ProviderConfigSchema = Type.Object({
  name: Type.Optional(Type.String({ maxLength: 100 })),
  apiKey: Type.Optional(Type.String({ minLength: 1 })),
  apiUrl: Type.Optional(Type.String({ format: 'uri' })),
  extraConfig: Type.Optional(Type.Record(Type.String(), Type.Any())),
});

export type ProviderConfigInput = Static<typeof ProviderConfigSchema>;

// ========== Validation Helper ==========
export function validateBody(schema: any) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const result = schema.validate(request.body);
      if (!result.success) {
        return reply.code(400).send({
          error: 'Validation error',
          details: result.error,
        });
      }
      request.body = result.value;
    } catch (err) {
      return reply.code(400).send({
        error: 'Invalid request body',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  };
}

export function validateParams(schema: any) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const result = schema.validate(request.params);
      if (!result.success) {
        return reply.code(400).send({
          error: 'Validation error',
          details: result.error,
        });
      }
      request.params = result.value;
    } catch (err) {
      return reply.code(400).send({
        error: 'Invalid request params',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  };
}

export function validateQuery(schema: any) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const result = schema.validate(request.query);
      if (!result.success) {
        return reply.code(400).send({
          error: 'Validation error',
          details: result.error,
        });
      }
      request.query = result.value;
    } catch (err) {
      return reply.code(400).send({
        error: 'Invalid query parameters',
        message: err instanceof Error ? err.message : 'Unknown error',
      });
    }
  };
}

// ========== Register Validation Routes ==========
export function registerValidationRoutes(app: FastifyInstance) {
  // 健康检查不需要验证
  app.get('/health', async () => ({ status: 'ok' }));

  // 公开端点
  app.get('/api/providers', async () => ({ providers: [] }));
  app.get('/api/models', async () => ({ providers: [], models: [] }));
  app.get('/api/nodes', async () => ([]));
  app.get('/api/nodes/definitions', async () => ([]));
}

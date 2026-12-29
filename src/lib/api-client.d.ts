/**
 * Types for `api()` in ./api.js, built from the generated ./api-types.d.ts
 * (which comes from Documentation/api-reference/openapi.yaml).
 *
 * With these, the editor knows which paths exist, which methods each path
 * takes, what body it wants and what it returns:
 *
 *   const { link } = await api('/api/join');              // link: Link | null
 *   await api('/api/join', { method: 'POST', body: { code } });
 *   await api('/api/me');  // type error: /me only takes DELETE
 *
 * One limit: a `${string}` in a path can stand for several segments, so
 * `/api/tools/${slug}/sessions` also matches `/api/tools/{slug}`.
 *
 * Nothing here exists at run time; Metro ignores .d.ts files.
 * To drop it: delete this file and the `@type` line above `api` in api.js.
 */
import type { paths } from './api-types';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type SpecPath = keyof paths & string;

/** '/tools/{slug}' -> `/tools/${string}` */
type Fill<S extends string> = S extends `${infer A}{${string}}${infer B}` ? `${A}${string}${Fill<B>}` : S;

/** Every path the app may call, with the /api prefix: '/api/join', `/api/tools/${string}`… */
export type ApiPath = { [K in SpecPath]: `/api${Fill<K>}` }[SpecPath];

/** The spec path a concrete path belongs to: '/api/tools/box-breathing' -> '/tools/{slug}'. */
export type SpecPathOf<P extends string> = { [K in SpecPath]: P extends `/api${Fill<K>}` ? K : never }[SpecPath];

type Operation<K extends SpecPath, M extends Method> = NonNullable<paths[K][M]> extends { responses: unknown }
  ? NonNullable<paths[K][M]>
  : never;

/** The methods a path takes, upper-case: 'GET' | 'POST' | … */
export type MethodsOf<P extends string> = {
  [M in Method]: Operation<SpecPathOf<P>, M> extends never ? never : Uppercase<M>;
}[Method];

type JsonOf<R> = R extends { content: { 'application/json': infer J } } ? J : null;

/** What a successful (2xx) answer contains. 204 is null, as api() returns. */
export type ApiResult<P extends string, M extends string> = Operation<SpecPathOf<P>, Lowercase<M> & Method> extends {
  responses: infer R;
}
  ? { [S in keyof R]: S extends 200 | 201 | 202 | 204 ? JsonOf<R[S]> : never }[keyof R]
  : never;

/** The JSON body a path and method take, or never when it takes none. */
export type ApiBody<P extends string, M extends string> = Operation<SpecPathOf<P>, Lowercase<M> & Method> extends {
  requestBody?: infer B;
}
  ? JsonOf<NonNullable<B>>
  : never;

export type ApiOptions<P extends string, M extends string> = {
  method?: M;
  body?: ApiBody<P, M>;
  signal?: AbortSignal;
};

/** The paths that take GET, so `api(path)` with no method is allowed. */
type GetPath = { [K in SpecPath]: Operation<K, 'get'> extends never ? never : `/api${Fill<K>}` }[SpecPath];

export type ApiFn = {
  /** A GET: `api('/api/join')`. */
  <P extends GetPath>(path: P, options?: ApiOptions<P, 'GET'>): Promise<ApiResult<P, 'GET'>>;
  /** Any other method: `api('/api/join', { method: 'POST', body })`. */
  <P extends ApiPath, M extends MethodsOf<P>>(path: P, options: ApiOptions<P, M> & { method: M }): Promise<ApiResult<P, M>>;
};

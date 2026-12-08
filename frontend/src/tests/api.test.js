import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import axios from 'axios';
import api from '../services/api';

describe('API Service & Axios Interceptors', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.location;
    window.location = originalLocation;
  });

  it('attaches Bearer token in request header if token is in localStorage', async () => {
    localStorage.setItem('access_token', 'valid-test-token-123');

    // Run the request interceptor handler directly
    const interceptor = api.interceptors.request.handlers[0];
    const initialConfig = { headers: {} };
    const modifiedConfig = interceptor.fulfilled(initialConfig);

    expect(modifiedConfig.headers['X-Access-Token']).toBe('Bearer valid-test-token-123');
    // Authorization stays free for nginx basic auth in front of the app
    expect(modifiedConfig.headers.Authorization).toBeUndefined();
  });

  it('does not attach X-Access-Token header if access_token is absent', async () => {
    const interceptor = api.interceptors.request.handlers[0];
    const initialConfig = { headers: {} };
    const modifiedConfig = interceptor.fulfilled(initialConfig);

    expect(modifiedConfig.headers['X-Access-Token']).toBeUndefined();
  });

  it('passes through successful responses unchanged', () => {
    const interceptor = api.interceptors.response.handlers[0];
    const sampleResponse = { status: 200, data: { ok: true } };
    const result = interceptor.fulfilled(sampleResponse);

    expect(result).toBe(sampleResponse);
  });

  it('clears localStorage session credentials on 401 response for app routes when no refresh_token', async () => {
    localStorage.setItem('access_token', 'stale-token');
    localStorage.setItem('user', JSON.stringify({ username: 'tester' }));

    const reloadMock = vi.fn();
    delete window.location;
    window.location = { reload: reloadMock };

    const interceptor = api.interceptors.response.handlers[0];
    const error401 = {
      config: { url: '/tasks' },
      response: { status: 401, data: { msg: 'Token expired' } }
    };

    await expect(interceptor.rejected(error401)).rejects.toEqual(error401);

    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(reloadMock).toHaveBeenCalled();
  });

  it('does not clear credentials on 401 for auth login/register routes', async () => {
    localStorage.setItem('access_token', 'existing-token');
    localStorage.setItem('user', JSON.stringify({ username: 'tester' }));

    const reloadMock = vi.fn();
    delete window.location;
    window.location = { reload: reloadMock };

    const interceptor = api.interceptors.response.handlers[0];
    const loginError = {
      config: { url: '/auth/login' },
      response: { status: 401, data: { error: 'Invalid email or password' } }
    };

    await expect(interceptor.rejected(loginError)).rejects.toEqual(loginError);

    expect(localStorage.getItem('access_token')).toBe('existing-token');
    expect(reloadMock).not.toHaveBeenCalled();
  });

  it('rotates token seamlessly on 401 when refresh_token exists', async () => {
    localStorage.setItem('access_token', 'stale-token');
    localStorage.setItem('refresh_token', 'valid-refresh-token');

    const axiosSpy = vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { access_token: 'new-refreshed-token' }
    });

    const interceptor = api.interceptors.response.handlers[0];
    const originalRequest = {
      url: '/tasks',
      headers: { 'X-Access-Token': 'Bearer stale-token' }
    };
    const error401 = {
      config: originalRequest,
      response: { status: 401, data: { msg: 'Token expired' } }
    };

    // Mock api call for retry
    const apiCallSpy = vi.spyOn(api, 'request').mockResolvedValueOnce({ status: 200, data: [] });

    await interceptor.rejected(error401);

    expect(axiosSpy).toHaveBeenCalledWith(
      expect.stringContaining('/auth/refresh'),
      {},
      expect.objectContaining({
        headers: { 'X-Access-Token': 'Bearer valid-refresh-token' }
      })
    );
    expect(localStorage.getItem('access_token')).toBe('new-refreshed-token');
    expect(originalRequest.headers['X-Access-Token']).toBe('Bearer new-refreshed-token');
    expect(apiCallSpy).toHaveBeenCalled();
  });

  it('sends the browser to the unlock page on a gate 401, without touching the app session', async () => {
    localStorage.setItem('access_token', 'still-valid-token');
    localStorage.setItem('refresh_token', 'still-valid-refresh');

    const assignMock = vi.fn();
    const reloadMock = vi.fn();
    delete window.location;
    window.location = { pathname: '/app/inbox', search: '?view=week', assign: assignMock, reload: reloadMock };
    const postSpy = vi.spyOn(axios, 'post');

    const interceptor = api.interceptors.response.handlers[0];
    const gateError = {
      config: { url: '/tasks', headers: {} },
      response: { status: 401, headers: { 'x-gate': 'login' }, data: { error: 'Workspace locked' } }
    };

    await expect(interceptor.rejected(gateError)).rejects.toEqual(gateError);

    expect(assignMock).toHaveBeenCalledWith('/gate/login?next=/app/inbox?view=week');
    expect(reloadMock).not.toHaveBeenCalled();
    expect(postSpy).not.toHaveBeenCalled();             // no token refresh attempt
    expect(localStorage.getItem('access_token')).toBe('still-valid-token');
    expect(localStorage.getItem('refresh_token')).toBe('still-valid-refresh');
  });

  it('goes to the unlock page if the gate locks during a token refresh', async () => {
    localStorage.setItem('access_token', 'stale-token');
    localStorage.setItem('refresh_token', 'valid-refresh-token');

    const assignMock = vi.fn();
    const reloadMock = vi.fn();
    delete window.location;
    window.location = { pathname: '/app/today', search: '', assign: assignMock, reload: reloadMock };

    vi.spyOn(axios, 'post').mockRejectedValueOnce({
      response: { status: 401, headers: { 'x-gate': 'login' } }
    });

    const interceptor = api.interceptors.response.handlers[0];
    const error401 = {
      config: { url: '/tasks', headers: {} },
      response: { status: 401, data: { msg: 'Token expired' } }
    };

    await expect(interceptor.rejected(error401)).rejects.toBeDefined();

    expect(assignMock).toHaveBeenCalledWith('/gate/login?next=/app/today');
    expect(reloadMock).not.toHaveBeenCalled();
    expect(localStorage.getItem('refresh_token')).toBe('valid-refresh-token');
  });

  it('clears credentials and redirects if refresh request fails', async () => {
    localStorage.setItem('access_token', 'stale-token');
    localStorage.setItem('refresh_token', 'expired-refresh-token');
    localStorage.setItem('taskmanager_outbox', JSON.stringify([{ id: 'op_1', type: 'CREATE' }]));
    localStorage.setItem('taskmanager_cached_tasks', JSON.stringify([{ id: 1, title: 'Private Task' }]));
    localStorage.setItem('tm_scratchpad', 'Private note');

    const reloadMock = vi.fn();
    delete window.location;
    window.location = { reload: reloadMock };

    vi.spyOn(axios, 'post').mockRejectedValueOnce(new Error('Refresh expired'));

    const interceptor = api.interceptors.response.handlers[0];
    const originalRequest = {
      url: '/tasks',
      headers: { 'X-Access-Token': 'Bearer stale-token' }
    };
    const error401 = {
      config: originalRequest,
      response: { status: 401, data: { msg: 'Token expired' } }
    };

    await expect(interceptor.rejected(error401)).rejects.toThrow('Refresh expired');

    expect(localStorage.getItem('access_token')).toBeNull();
    expect(localStorage.getItem('refresh_token')).toBeNull();
    expect(localStorage.getItem('taskmanager_outbox')).toBeNull();
    expect(localStorage.getItem('taskmanager_cached_tasks')).toBeNull();
    expect(localStorage.getItem('tm_scratchpad')).toBeNull();
    expect(reloadMock).toHaveBeenCalled();
  });
});



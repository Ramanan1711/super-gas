import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getApiPermissionForRequest } from '@/lib/admin-permissions';

describe('getApiPermissionForRequest', () => {
  it('maps customer, driver, alert, legacy delivery, and report routes to sub-page permissions', () => {
    assert.equal(getApiPermissionForRequest('/api/customers', 'GET'), 'customers');
    assert.equal(getApiPermissionForRequest('/api/customers', 'POST'), 'customers.manage');
    assert.equal(getApiPermissionForRequest('/api/customers/cust_1', 'PATCH'), 'customers.manage');
    assert.equal(getApiPermissionForRequest('/api/customers/cust_1/ledger', 'GET'), 'customers.ledger');

    assert.equal(getApiPermissionForRequest('/api/drivers', 'GET'), null);
    assert.equal(getApiPermissionForRequest('/api/drivers', 'POST'), 'delivery-partners.add');

    assert.equal(getApiPermissionForRequest('/api/realtime/alerts', 'POST'), 'dispatch');
    assert.equal(getApiPermissionForRequest('/api/deliveries/del_1', 'PATCH'), 'dispatch.create');

    assert.equal(getApiPermissionForRequest('/api/admin/reports/activities', 'GET'), 'reports.export');
  });
});

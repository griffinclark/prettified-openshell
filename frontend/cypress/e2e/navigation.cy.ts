import { interceptAll } from '../support/intercepts';

describe('Navigation', () => {
  beforeEach(() => {
    interceptAll();
    cy.login();
  });

  it('shows sidebar navigation items', () => {
    cy.visit('/workspaces/default/sandboxes');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('nav[aria-label="Primary navigation"]').within(() => {
      cy.contains('Requests').should('be.visible');
      cy.contains('Agents').should('be.visible');
      cy.contains('Connections').should('be.visible');
      cy.contains('Shared types').should('be.visible');
      cy.contains('Rules for every agent').should('be.visible');
      cy.contains('Runs on').should('be.visible');
      cy.contains('Settings').should('be.visible');
    });
  });

  it('navigates to the gateway via sidebar', () => {
    cy.visit('/workspaces');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('[data-testid="nav-page-/gateway"]').click();
    cy.wait('@gateway');
    cy.url().should('include', '/gateway');
    cy.contains('h1', 'Gateway').should('be.visible');
  });

  it('goes to the list of workspaces from the workspace switcher', () => {
    cy.visit('/gateway');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('[data-testid="workspace-switcher"]').click();
    cy.contains('All workspaces').click();
    cy.wait('@listWorkspaces');
    cy.url().should('match', /\/workspaces$/);
    cy.contains('h1', 'Workspaces').should('be.visible');
  });

  it('opens a workspace on its agents, and names it in the switcher', () => {
    cy.visit('/workspaces/default');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.url().should('include', '/workspaces/default/sandboxes');
    cy.get('[data-testid="workspace-switcher"]').should('contain', 'default');
  });

  it('breadcrumb leads back from a page within a section', () => {
    cy.visit('/workspaces/default/create-sandbox');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('nav[aria-label="Breadcrumb"]').contains('Agents').click();
    cy.url().should('match', /\/workspaces\/default\/sandboxes$/);
  });

  it('names who is signed in', () => {
    cy.visit('/workspaces');
    cy.wait('@authConfig');
    cy.wait('@whoami');

    cy.get('[data-testid="current-user"]').should('contain', 'Test User');
  });

  it('redirects unknown routes to /workspaces', () => {
    cy.visit('/nonexistent-page');
    cy.wait('@authConfig');
    cy.url().should('include', '/workspaces');
  });
});

interface RefundFixture { partial: string; tooLarge: string; error: string }

describe('Refund form', () => {
  let data: RefundFixture

  beforeEach(() => {
    cy.fixture<RefundFixture>('refunds').then(value => { data = value })
    cy.request('POST', '/api/reset').its('body.reset').should('eq', true)
    cy.visit('/')
    cy.get('[data-testid=paid]').should('have.text', '$120.00')
  })

  afterEach(() => {
    cy.request('POST', '/api/reset').its('body.reset').should('eq', true)
  })

  const submit = (amount: string) => {
    cy.get('#amount').clear().type(amount)
    cy.get('#refund-form button[type=submit]').click()
  }

  function checkStored(refunded: number, refundCount: number) {
    cy.request('/api/order').its('body').should('include', {
      refunded, refundableRemaining: 12000 - refunded
    })
    cy.request('/api/refunds').its('body').should('have.length', refundCount)
  }

  it('RF-T22-real-partial', () => {
    cy.intercept('POST', '/api/refunds').as('realRefund')
    submit(data.partial)
    cy.wait('@realRefund').then(({ request, response }) => {
      expect(request.body.amount).to.eq(4000)
      expect(response?.statusCode).to.eq(201)
      expect(response?.body.allocation).to.deep.eq({ card: 3000, credit: 1000 })
    })
    cy.reload()
    cy.get('[data-testid=remaining]').should('have.text', '$80.00')
    cy.get('[data-testid=refunded]').should('have.text', '$40.00')
    cy.get('#refunds li').should('have.text', '$40.00 · PENDING · card $30.00 · credit $10.00')
    checkStored(4000, 1)
  })

  it('RF-T20-real-over-limit', () => {
    cy.intercept('POST', '/api/refunds').as('realRejection')
    submit(data.tooLarge)
    cy.wait('@realRejection').its('response.statusCode').should('eq', 409)
    cy.get('#result').should('have.text', 'Refund total cannot exceed the amount actually paid.')
    cy.get('[data-testid=refunded]').should('have.text', '$0.00')
    cy.get('[data-testid=remaining]').should('have.text', '$120.00')
    cy.get('#refunds li').should('have.text', 'No refunds requested.')
    checkStored(0, 0)
  })

  it('JS-S01-stub-and-recovery', () => {
    cy.intercept({ method: 'POST', pathname: '/api/refunds', times: 1 }, {
      statusCode: 503,
      body: { error: data.error }
    }).as('controlledFailure')
    submit(data.partial)
    cy.wait('@controlledFailure').its('response.statusCode').should('eq', 503)
    cy.get('#result').should('have.text', data.error)
    checkStored(0, 0)
    cy.intercept('POST', '/api/refunds').as('realRetry')
    submit(data.partial)
    cy.wait('@realRetry').its('response.statusCode').should('eq', 201)
    cy.get('[data-testid=remaining]').should('have.text', '$80.00')
    checkStored(4000, 1)
  })
})

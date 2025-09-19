(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-IDENTITY-ALREADY-EXISTS u101)
(define-constant ERR-INVALID-DID u102)
(define-constant ERR-INVALID-HASH u103)
(define-constant ERR-INVALID-RECOVERY-KEY u104)
(define-constant ERR-INVALID-STATUS u105)
(define-constant ERR-INVALID-TIMESTAMP u106)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u107)
(define-constant ERR-INVALID-METADATA u108)
(define-constant ERR-INVALID-UPDATE-PARAM u109)
(define-constant ERR-MAX-IDENTITIES-EXCEEDED u110)
(define-constant ERR-INVALID-FEE u111)
(define-constant ERR-RECOVERY-NOT-ALLOWED u112)
(define-constant ERR-STATUS-UPDATE-NOT-ALLOWED u113)
(define-constant ERR-INVALID-EMAIL u114)
(define-constant ERR-INVALID-PHONE u115)
(define-constant ERR-INVALID-LOCATION u116)
(define-constant ERR-INVALID-AGE u117)
(define-constant ERR-INVALID-GENDER u118)
(define-constant ERR-INVALID-OCCUPATION u119)
(define-constant ERR-INVALID-VERIFICATION-LEVEL u120)

(define-data-var next-identity-id uint u0)
(define-data-var max-identities uint u1000000)
(define-data-var registration-fee uint u5000)
(define-data-var authority-contract (optional principal) none)

(define-map identities
  uint
  {
    did: (string-ascii 42),
    hash: (buff 32),
    created-at: uint,
    status: (string-ascii 10),
    recovery-key: (optional principal),
    metadata: {
      email: (optional (string-ascii 100)),
      phone: (optional (string-ascii 20)),
      location: (optional (string-ascii 100)),
      age: (optional uint),
      gender: (optional (string-ascii 10)),
      occupation: (optional (string-ascii 50))
    },
    verification-level: uint
  }
)

(define-map identities-by-did
  (string-ascii 42)
  uint)

(define-map identity-updates
  uint
  {
    update-did: (string-ascii 42),
    update-hash: (buff 32),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-identity (id uint))
  (map-get? identities id)
)

(define-read-only (get-identity-updates (id uint))
  (map-get? identity-updates id)
)

(define-read-only (is-identity-registered (did (string-ascii 42)))
  (is-some (map-get? identities-by-did did))
)

(define-private (validate-did (did (string-ascii 42)))
  (if (and (> (len did) u0) (<= (len did) u42))
      (ok true)
      (err ERR-INVALID-DID))
)

(define-private (validate-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
      (ok true)
      (err ERR-INVALID-HASH))
)

(define-private (validate-recovery-key (key (optional principal)))
  (ok true)
)

(define-private (validate-status (status (string-ascii 10)))
  (if (or (is-eq status "active") (is-eq status "suspended") (is-eq status "deactivated"))
      (ok true)
      (err ERR-INVALID-STATUS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-email (email (optional (string-ascii 100))))
  (ok true)
)

(define-private (validate-phone (phone (optional (string-ascii 20))))
  (ok true)
)

(define-private (validate-location (loc (optional (string-ascii 100))))
  (ok true)
)

(define-private (validate-age (age (optional uint)))
  (match age a (if (>= a u18) (ok true) (err ERR-INVALID-AGE)) (ok true))
)

(define-private (validate-gender (gender (optional (string-ascii 10))))
  (ok true)
)

(define-private (validate-occupation (occ (optional (string-ascii 50))))
  (ok true)
)

(define-private (validate-verification-level (level uint))
  (if (<= level u5)
      (ok true)
      (err ERR-INVALID-VERIFICATION-LEVEL))
)

(define-private (validate-metadata (meta {email: (optional (string-ascii 100)), phone: (optional (string-ascii 20)), location: (optional (string-ascii 100)), age: (optional uint), gender: (optional (string-ascii 10)), occupation: (optional (string-ascii 50))}))
  (begin
    (try! (validate-email (get email meta)))
    (try! (validate-phone (get phone meta)))
    (try! (validate-location (get location meta)))
    (try! (validate-age (get age meta)))
    (try! (validate-gender (get gender meta)))
    (try! (validate-occupation (get occupation meta)))
    (ok true)
  )
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-identities (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-MAX-IDENTITIES-EXCEEDED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-identities new-max)
    (ok true)
  )
)

(define-public (set-registration-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-FEE))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set registration-fee new-fee)
    (ok true)
  )
)

(define-public (register-identity
  (did-string (string-ascii 42))
  (identity-hash (buff 32))
  (recovery-address (optional principal))
  (meta {email: (optional (string-ascii 100)), phone: (optional (string-ascii 20)), location: (optional (string-ascii 100)), age: (optional uint), gender: (optional (string-ascii 10)), occupation: (optional (string-ascii 50))})
  (verification-level uint)
)
  (let (
        (next-id (var-get next-identity-id))
        (current-max (var-get max-identities))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-IDENTITIES-EXCEEDED))
    (try! (validate-did did-string))
    (try! (validate-hash identity-hash))
    (try! (validate-recovery-key recovery-address))
    (try! (validate-metadata meta))
    (try! (validate-verification-level verification-level))
    (asserts! (is-none (map-get? identities-by-did did-string)) (err ERR-IDENTITY-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get registration-fee) tx-sender authority-recipient))
    )
    (map-set identities next-id
      {
        did: did-string,
        hash: identity-hash,
        created-at: block-height,
        status: "active",
        recovery-key: recovery-address,
        metadata: meta,
        verification-level: verification-level
      }
    )
    (map-set identities-by-did did-string next-id)
    (var-set next-identity-id (+ next-id u1))
    (print { event: "identity-registered", id: next-id })
    (ok next-id)
  )
)

(define-public (update-identity
  (identity-id uint)
  (update-did (string-ascii 42))
  (update-hash (buff 32))
)
  (let ((identity (map-get? identities identity-id)))
    (match identity
      i
        (begin
          (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-NOT-AUTHORIZED))
          (try! (validate-did update-did))
          (try! (validate-hash update-hash))
          (let ((existing (map-get? identities-by-did update-did)))
            (match existing
              existing-id
                (asserts! (is-eq existing-id identity-id) (err ERR-IDENTITY-ALREADY-EXISTS))
              (begin true)
            )
          )
          (let ((old-did (get did i)))
            (if (is-eq old-did update-did)
                (ok true)
                (begin
                  (map-delete identities-by-did old-did)
                  (map-set identities-by-did update-did identity-id)
                  (ok true)
                )
            )
          )
          (map-set identities identity-id
            (merge i {
              did: update-did,
              hash: update-hash,
              created-at: block-height
            })
          )
          (map-set identity-updates identity-id
            {
              update-did: update-did,
              update-hash: update-hash,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "identity-updated", id: identity-id })
          (ok true)
        )
      (err ERR-NOT-AUTHORIZED)
    )
  )
)

(define-public (deactivate-identity (identity-id uint))
  (let ((identity (map-get? identities identity-id)))
    (match identity
      i
        (begin
          (asserts! (is-eq tx-sender (as-contract tx-sender)) (err ERR-NOT-AUTHORIZED))
          (map-set identities identity-id
            (merge i { status: "deactivated" })
          )
          (print { event: "identity-deactivated", id: identity-id })
          (ok true)
        )
      (err ERR-NOT-AUTHORIZED)
    )
  )
)

(define-public (recover-identity (identity-id uint) (new-owner principal))
  (let ((identity (map-get? identities identity-id)))
    (match identity
      i
        (begin
          (asserts! (is-eq tx-sender (unwrap-panic (get recovery-key i))) (err ERR-RECOVERY-NOT-ALLOWED))
          (map-set identities identity-id
            (merge i { recovery-key: (some new-owner) })
          )
          (print { event: "identity-recovered", id: identity-id })
          (ok true)
        )
      (err ERR-NOT-AUTHORIZED)
    )
  )
)

(define-public (get-identity-count)
  (ok (var-get next-identity-id))
)

(define-public (check-identity-existence (did (string-ascii 42)))
  (ok (is-identity-registered did))
)

(define-read-only (is-valid-identity (principal-to-check principal))
  (let ((id (unwrap! (map-get? identities { principal: principal-to-check }) false)))
    (and (is-eq (get status id) "active") (is-some (get did id)))
  )
)
import { Link } from "react-router";
import { useAuth } from "../auth";

export function Home() {
  const { user } = useAuth();
  return (
    <>
      <section className="hero">
        <h1>Diploma digjitale që verifikohen në pak sekonda</h1>
        <p>
          KADIS lëshon diplomat e Universitetit të Prishtinës si kredenciale të verifikueshme (W3C VC 2.0), të vulosura elektronikisht dhe të regjistruara në
          një blockchain privat të konsorciumit. Kushdo mund ta verifikojë një diplomë pa llogari dhe pa i besuar një serveri të vetëm.
        </p>
        <div className="actions">
          <Link to="/verifiko" className="btn btn-gold">
            Verifiko një diplomë
          </Link>
          <Link to={user ? "/staf" : "/hyr"} className="btn btn-light">
            {user ? "Paneli i stafit" : "Hyrja e stafit"}
          </Link>
          <Link to="/rrjeti" className="btn btn-light">
            Shiko rrjetin blockchain
          </Link>
        </div>
      </section>

      <div className="grid grid-3">
        <div className="card">
          <div className="step-num">1</div>
          <h3>Lëshimi</h3>
          <p className="muted">
            SEMS e njofton KADIS kur studenti i plotëson kushtet. Lidhësi kontrollon ECTS-të, notën dhe akreditimin e AKA-s. Referenti, dekani dhe rektori e miratojnë me
            radhë.
          </p>
        </div>
        <div className="card">
          <div className="step-num">2</div>
          <h3>Vula dhe ankorimi</h3>
          <p className="muted">
            Diploma vuloset me çelësin P-256 të universitetit (ecdsa-jcs-2019). Gjurma SHA-256 e saj regjistrohet në kontratën DiplomaRegistry, në një rrjet Hyperledger
            Besu me 4 validatorë (QBFT).
          </p>
        </div>
        <div className="card">
          <div className="step-num">3</div>
          <h3>Verifikimi</h3>
          <p className="muted">
            Kodi QR në diplomë hap këtë portal. Shfletuesi juaj e dekripton kopjen, rillogarit gjurmën, lexon kontratat dhe kontrollon vulën. Çelësi i kopjes nuk dërgohet
            kurrë te serveri.
          </p>
        </div>
      </div>

      <div className="card">
        <h3>Çfarë ruhet në blockchain?</h3>
        <p className="muted" style={{ marginBottom: 0 }}>
          Vetëm gjurma kriptografike e diplomës, institucioni, llogaria lëshuese, koha dhe statusi (aktive ose e revokuar). Asnjë e dhënë personale nuk shkon në zinxhir:
          emri, nota dhe të dhënat e tjera mbeten te diplomuesi dhe në bazën e enkriptuar të universitetit.
        </p>
      </div>
    </>
  );
}

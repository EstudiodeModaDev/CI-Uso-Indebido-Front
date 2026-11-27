import { Link } from 'react-router-dom'
import './PreguntasFrecuentes.css'
import AuthLayout from '../common/AuthLayout'
import { PREGUNTAS_FRECUENTES } from './preguntasFrecuentes.data'

// Página pública: se puede abrir sin sesión, desde el enlace del login.
function PreguntasFrecuentes() {
  return (
    <AuthLayout
      eyebrow="Ayuda"
      title="Resuelve tus dudas sobre el beneficio de descuentos."
      description="Consulta cómo se valida tu identidad, cómo funciona el código de verificación y a quién acudir si algo no sale como esperabas."
    >
      <div className="faq__card">
        <header className="faq__header">
          <h1>Preguntas frecuentes</h1>
          <p>Todo lo que necesitas saber antes de redimir tu descuento</p>
        </header>

        {PREGUNTAS_FRECUENTES.map((grupo, index) => (
          <div key={grupo.titulo}>
            {index > 0 && <div className="faq__divider" />}
            <section className="faq__section">
              <h2>{grupo.titulo}</h2>
              <div className="faq__list">
                {grupo.preguntas.map((item) => (
                  <details key={item.pregunta} className="faq__item">
                    <summary className="faq__question">{item.pregunta}</summary>
                    <div className="faq__answer">
                      {item.respuesta && <p>{item.respuesta}</p>}
                      {item.casos?.map((caso) => (
                        <div key={caso.titulo} className="faq__case">
                          <h3>{caso.titulo}</h3>
                          <p>{caso.texto}</p>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </section>
          </div>
        ))}

        <div className="faq__divider" />

        <div className="faq__actions">
          <Link to="/login" className="faq__link">
            Volver al inicio de sesión
          </Link>
        </div>

        <p className="faq__footer">
          © {new Date().getFullYear()} Estudio de Moda. Todos los derechos
          reservados.
        </p>
      </div>
    </AuthLayout>
  )
}

export default PreguntasFrecuentes

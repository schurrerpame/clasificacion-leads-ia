/*
 * Recuerda de dónde viene la visita y lo copia en los campos ocultos del formulario.
 *
 * Sin permiso no guarda nada en el navegador: solo usa la dirección de la página
 * abierta. Para guardar, llama a origenVisita.permitir() cuando la persona acepte
 * las cookies de medición, y a origenVisita.retirar() si cambia de idea.
 */
(function () {
  'use strict';

  var CLAVE = 'origen_visita';
  var CAMPOS = ['utm_source', 'utm_medium', 'utm_campaign'];

  function leerPagina() {
    var parametros = new URLSearchParams(location.search);
    var origen = { pagina_entrada: location.pathname };
    CAMPOS.forEach(function (campo) {
      origen[campo] = parametros.get(campo) || '';
    });

    if (!origen.utm_source && document.referrer) {
      var anterior = new URL(document.referrer).hostname;
      if (anterior && anterior !== location.hostname) {
        origen.utm_source = anterior;
        origen.utm_medium = 'referral';
      }
    }
    return origen;
  }

  function leerGuardado() {
    try {
      return JSON.parse(sessionStorage.getItem(CLAVE));
    } catch (error) {
      return null;
    }
  }

  var actual = leerPagina();

  function elegir() {
    var guardado = leerGuardado();
    // Una campaña nueva sustituye a la anterior. Navegar por la web, no.
    return guardado && !actual.utm_source ? guardado : actual;
  }

  function rellenar() {
    var origen = elegir();
    document.querySelectorAll('form[data-origen]').forEach(function (formulario) {
      Object.keys(origen).forEach(function (campo) {
        var control = formulario.elements[campo];
        if (control) control.value = origen[campo];
      });
    });
  }

  window.origenVisita = {
    permitir: function () {
      try {
        sessionStorage.setItem(CLAVE, JSON.stringify(elegir()));
      } catch (error) {
        // Almacenamiento bloqueado: el formulario funciona igual, sin memoria.
      }
      rellenar();
    },
    retirar: function () {
      try {
        sessionStorage.removeItem(CLAVE);
      } catch (error) {
        // Nada que borrar.
      }
      rellenar();
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', rellenar);
  } else {
    rellenar();
  }
})();

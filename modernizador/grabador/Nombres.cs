using OpenCBS.Enums;

namespace Modernizador.Grabador
{
    /// <summary>Nombres propios para los archivos de casos: no dependen de las clases de OpenCBS.</summary>
    internal static class Nombres
    {
        public static string De(OLoanTypes tipo)
        {
            return tipo == OLoanTypes.Flat ? "interes-plano"
                : tipo == OLoanTypes.DecliningFixedPrincipal ? "capital-fijo"
                : "cuota-fija";
        }

        public static string De(OInterestScheme baseDias)
        {
            return baseDias == OInterestScheme.ActualActual ? "real-real"
                : baseDias == OInterestScheme.Actual360 ? "real-360"
                : baseDias == OInterestScheme.ThirtyActual ? "30-real"
                : "30-360";
        }

        public static string De(ORoundingType ajuste)
        {
            return ajuste == ORoundingType.Begin ? "primera"
                : ajuste == ORoundingType.End ? "ultima"
                : "aproximado";
        }

        public static string De(DiaInhabil diaInhabil)
        {
            return diaInhabil == DiaInhabil.Antes ? "adelantar"
                : diaInhabil == DiaInhabil.Despues ? "atrasar"
                : "no-mover";
        }
    }
}

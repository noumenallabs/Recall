import re
SUB=str.maketrans('0123456789','₀₁₂₃₄₅₆₇₈₉'); SUP=str.maketrans('0123456789+-','⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻')
SP=r'(Na|K|Ca|Mg|Cl|HCO3|H|Fe|Zn|Cu|Li|NH4|PO4|HPO4|H2PO4|SO4|NO3|NO2|OH|Co|Mn|Al|Ba|Sr)'
PAT=re.compile(r'(?<![A-Za-z0-9])'+SP+r'(\d?)([+\-])(?![A-Za-z0-9+\-])')
def fix(s):
    def r(m):
        sp,ch,sg=m.groups()
        return sp.translate(SUB)+(ch+sg).translate(SUP)
    return PAT.sub(r,s)
if __name__=='__main__':
    for t in ['K+ and Na+ channels','Ca2+ influx','HCO3- falls','Fe2+ to Fe3+','NH4+ excretion','Cl- shift','CD4+ T cells','HbA1c-','pH 7.2-7.4','vitamin K-dependent','H+ secretion','Na+/K+ ATPase','grade I-II']: print(t,'->',fix(t))

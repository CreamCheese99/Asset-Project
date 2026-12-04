import React from 'react'
import sietLogo from '../../image/siet-logo-png-1.svg'
import fightLogo from '../../image/background_FIGHT2565_final-01-2.svg'

function LogoSection() {
  return (
    <div className="w-96 space-y-8">
      <div className="flex justify-center items-center gap-10 mb-[54px]">
        <img className="w-20 h-20" src={sietLogo} alt="Institution Logo" />
        <img className="w-[177.78px] h-20" src={fightLogo} alt="KMITL Fight Logo" />
      </div>
    </div>
  )
}

export default LogoSection